"""在隔離測試站驗收三種角色，僅使用臨時密碼。"""
import os, secrets, subprocess, sys
from playwright.sync_api import sync_playwright

def check(browser, width):
    password=secrets.token_urlsafe(20)
    server=subprocess.Popen(['node','scripts/lab.js'],env={**os.environ,'LAB_PASSWORD':password},stdout=subprocess.PIPE,text=True)
    try:
        url=server.stdout.readline().strip().split()[-1]
        page=browser.new_page(viewport=dict(width=width,height=960 if width>500 else 844))
        page.set_default_timeout(12000)
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        click=page.click
        wait=page.wait_for_selector
        def eventually(expr):
            for _ in range(80):
                if page.evaluate(expr):return
                page.wait_for_timeout(100)
            raise AssertionError(expr)
        def shot(name):
            page.mouse.move(0,0)
            page.wait_for_timeout(380)
            issues=page.evaluate("""()=>[...document.querySelectorAll('button,input,select,textarea')].filter(b=>{
              const r=b.getBoundingClientRect();
              return !b.closest('[inert]')&&r.width&&(r.left < -1 || r.right>innerWidth+1||b.clientWidth+2<b.scrollWidth&&b.tagName==='BUTTON')
            }).map(b=>b.outerHTML.slice(0,80))""")
            if issues or not page.evaluate('document.documentElement.scrollWidth<=innerWidth'):
                print('版面異常',width,name,issues,flush=True)
                errors.append(name)
            if width in (1440,390):
                page.screenshot(path=f'docs/v1/{name}-{width}.png',full_page=True)
        def act(cmd):
            click('[data-course="'+cmd+'"]')
        page.goto(url)
        wait('.lead')
        shot('landing')
        if width<=1050:
            click('.hamb')
            wait('#publicnav.expanded')
            click('.hamb')
        click('.maincta')
        wait('[data-form=register]')
        shot('register')
        click('.links [data-go=login]')
        shot('login')
        for code,name in [('s01','student'),('t01','teacher'),('a01','admin')]:
            if code!='s01':click('.signin')
            if code=='a01':click('[data-go=admin]')
            page.fill('[name=login]',code)
            click('[data-reveal]')
            assert page.locator('[name=password]').get_attribute('type')=='text'
            click('[data-reveal]')
            page.fill('[name=password]',password)
            click('button.primary')
            wait('.management' if code=='a01' else '.catalog')
            shot(name)
            if code=='a01':
                click('.card[data-go=users]')
                wait('#userSearch')
                page.fill('#userSearch','s01')
                shot('users')
                click('[data-go^="op:disable"]')
                click('#verify [value=no]')
                wait('#verify',state='hidden')
                break
            page.fill('#filter','IM301')
            assert page.locator('article').count()==1
            click('article button')
            wait('.overview')
            if code=='s01':
                shot('detail')
                if width in (1440,390):
                    click('summary:has-text("直式短影音")')
                    box=page.locator('.extra:has(summary:text("直式短影音"))')
                    box.locator('input').nth(0).fill('外鍵快速複習')
                    box.locator('input').nth(1).set_input_files('scripts/media/0.webm')
                    box.locator('input').nth(3).fill('2')
                    box.locator('input').nth(4).fill('認識外鍵')
                    click('text=置中裁切並即時錄製')
                    wait('text=錄製完成')
                    click('text=送審目前預覽')
                    wait('text=已送審')
                    shot('produce')
                act('tab:media')
                wait('video')
                eventually("document.querySelector('video').readyState>=1")
                page.fill('#q','主鍵')
                click('#sBtn')
                wait('#sres mark')
                click('#sres .cite')
                page.fill('#q','')
                if width<=1050:
                    click('button[data-pane=lessons]')
                    shot('chapters')
                    click('button[data-pane=tutor]')
                page.check('#shareQuestion')
                page.fill('#ask','外鍵')
                click('#aBtn')
                wait('#chat .cite')
                assert '未產生 AI 回答' in page.inner_text('#chat')
                shot('studio')
                click('#chat .cite')
                eventually("document.querySelector('video')?.currentTime>=8 && document.querySelector('#videoTitle').textContent.includes('外鍵')")
                eventually("!document.querySelector('video').paused")
                page.eval_on_selector('video','v=>v.pause()')
                click('header [data-theme-toggle]')
                shot('dark')
                if width<=1050:
                    click('[data-go=menu]')
                    shot('menu')
                    click('.dismiss')
                click('header summary')
                click('.pop [data-go=profile]')
                wait('[data-form=profile]')
                shot('profile')
                if width>1050:
                    click("[data-collapse]")
                    click("[data-collapse]")
                page.reload()
                wait('.catalog')
                assert page.evaluate("document.documentElement.dataset.theme==='dark'")
                click('header [data-theme-toggle]')
            else:
                if width in (1440,390):
                    click('summary:has-text("學習難點")')
                    click('text=查看排行')
                    wait('progress')
                    click('summary:has-text("腳本工作室")')
                    screen=page.locator('.extra:has(summary:text("腳本工作室"))')
                    screen.locator('input').fill('外鍵')
                    screen.locator('textarea').fill('從修課表連結學生資料表。')
                    click('text=儲存新版本')
                    wait('text=已儲存版本')
                    shot('insights')
                    click('summary:has-text("直式短影音")')
                    click('text=查看短影音')
                    for op in ['approved','live','offline']:
                        click('[data-state='+op+']')
                        click('#verify [value=yes]')
                        if op=='live':
                            wait('[data-state=offline]')
                            shot('review')
                    wait('article b:text("下架")')
                act('edit')
                page.set_input_files('#upload',dict(name='test.png',mimeType='image/png',buffer=page.screenshot(clip=dict(x=0,y=0,width=300,height=180))))
                wait('#preview img')
                click('#editor .primary')
                wait('.overview .usercover')
                eventually("document.querySelector('.usercover').naturalWidth===960")
                act('tab:roster')
                wait('#panel table')
                wait('#notice',state='hidden')
                shot('roster')
            click('header summary')
            click('.pop [data-go=logout]')
            wait('.signin')
        page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
        assert page.evaluate("caches.open('focusflow-static-v1').then(c=>c.keys()).then(rs=>rs.length===4 && rs.every(r=>!r.url.includes('/api/')))")
        page.context.set_offline(True)
        page.goto(url+"/offline-check")
        wait("text=目前離線")
        page.context.set_offline(False)
        assert not errors,errors
        print(width,'通過',flush=True)
    except Exception:
        print(width,errors,flush=True)
        raise
    finally:
        page.close()
        server.terminate()
        server.wait()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'))
    for width in map(int,sys.argv[1:] or [1440,390,820,360,1280,1920]):
        check(browser,width)
