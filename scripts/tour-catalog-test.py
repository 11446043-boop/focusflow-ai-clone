"""在本機 HTTPS 測試兩個獨立瀏覽器情境。模擬 LINE 身分與影片，不連外。"""
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright

fixture = """
import {createApp} from "./tour-app.js";
import {createServer} from "node:https";
import {readFileSync} from "node:fs";
import {randomUUID,createHash} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";

const db=new PGlite();
const ddl=readFileSync("sql/tour-catalog.sql","utf8");
await db.exec("CREATE ROLE ff_tour_catalog;");
await db.exec(ddl.replace("current_database() <> 'focusflow_showcase'","current_database() <> 'postgres'"));
await db.exec("SET ROLE ff_tour_catalog");
const sub=randomUUID();
const env={LINE_LOGIN_ID:"123",LINE_LOGIN_SECRET:randomUUID(),
    TOUR_PUBLISHER_HASHES:createHash("sha256").update(sub).digest("base64url")};
const app=createApp({
  env,catalogDB:db,
  videoRequest:async()=>Response.json({title:"資料庫課程"}),
  request:async(url,o)=>{
    if(url.endsWith("/token"))return Response.json({id_token:randomUUID()});
    if(url.endsWith("/verify"))return Response.json({sub,nonce:o.body.get("nonce"),aud:"123",iss:"https://access.line.me",exp:Date.now()/1000+60});
    throw Error("禁止外部呼叫");
  }
});
const server=createServer({key:readFileSync(process.argv[1]),cert:readFileSync(process.argv[2])},app);
server.listen(0,"127.0.0.1",()=>{
  env.TOUR_URL="https://127.0.0.1:"+server.address().port;
  console.log(env.TOUR_URL);
});
"""


def run(url, browser):
    errors = []

    def new_page(width):
        page = browser.new_page(ignore_https_errors=True, service_workers='block',
                                viewport={'width': width, 'height': 915})
        page.set_default_timeout(7000)
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('dialog', lambda d: d.accept())
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url + "/")
                   else r.fulfill(content_type="text/html", body="隔離測試用播放器"))
        return page

    def check(page):
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
        assert not page.evaluate("""[...document.querySelectorAll('button,input,iframe,textarea')]
            .some(b=>b.offsetWidth && b.getBoundingClientRect().right>innerWidth+1)""")

    teacher, student = new_page(1440), new_page(360)
    start = teacher.request.get(url+"/tour/line/start", max_redirects=0)
    state = parse_qs(urlparse(start.headers['location']).query)["state"][0]
    login = teacher.request.get(url+"/tour/line/callback?code=test&state="+state, max_redirects=0)
    assert login.headers['location'] == '/#line'
    teacher.goto(url+"/#teacher")
    teacher.click('a[href="#youtube"]')
    teacher.fill('[name=address]', 'https://youtu.be/testvideo17?si=private')
    teacher.fill('[name=transcript]', '00:08.250 索引可加速查詢')
    teacher.click('#ytForm button')
    teacher.wait_for_selector('iframe#lesson')
    student.goto(url+"/#catalog")
    student.wait_for_selector('.catalogCard')
    assert student.locator('.catalogCard').count() == 2
    teacher.click('.bar a[href="#teacher"]')
    teacher.wait_for_selector('.publishForm')
    check(teacher)
    teacher.check('.publishForm [name=rights]')
    teacher.check('.publishForm [name=captions]')
    teacher.click('.publishForm button')
    teacher.wait_for_selector('.publishForm a[href="#course/3"]')
    student.click('#refreshList')
    student.wait_for_selector('a[href="#course/3"]')
    student.reload()
    student.wait_for_selector('a[href="#course/3"]')
    assert not student.locator('[data-withdraw]').count()
    check(student)
    student.click('a[href="#course/3"]')
    student.wait_for_selector('iframe#lesson')
    assert "索引可加速查詢" in student.inner_text("#cues")
    student.goto(url+"/#course/3/8.25")
    student.wait_for_selector('iframe#lesson[src*="start=8"]')
    check(student)
    teacher.click('a[href="#catalog"]')
    teacher.wait_for_selector('[data-withdraw="3"]')
    check(teacher)
    teacher.click('[data-withdraw="3"]')
    teacher.wait_for_selector('[data-withdraw="3"]', state='detached')
    student.reload()
    student.get_by_text("查看最新清單").wait_for()
    student.click('#loadingCourse a')
    student.wait_for_selector('.catalogCard')
    assert student.locator('.catalogCard').count() == 2
    student.click('a[href="#student"]')
    student.wait_for_selector('video#lesson')
    check(student)
    print('桌機教師發布、手機學生讀取、重整、時間連結、下架及失效處理通過')


with tempfile.TemporaryDirectory() as directory:
    key, cert = (str(Path(directory) / name) for name in ('tls.key', 'tls.crt'))
    subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                    '-keyout', key, '-out', cert, '-subj', '/CN=localhost'],
                   stderr=subprocess.DEVNULL, check=True)
    server = subprocess.Popen(['node', '--input-type=module', '-e', fixture, key, cert],
                              stdout=subprocess.PIPE, text=True)
    try:
        site = server.stdout.readline().strip()
        assert site.startswith('https://127.0.0.1:')
        with sync_playwright() as pw:
            run(site, pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox']))
    finally:
        server.terminate()
        server.wait()
