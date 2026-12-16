"""隔離驗收學習工具，攔截 Gemini 並實際產生 PDF 與短片。"""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os, subprocess, json, tempfile

out = Path(os.getenv("FF_SCREEN_DIR",tempfile.mkdtemp()))
out.mkdir(exist_ok=True)
url = "http://127.0.0.1:"+os.environ.get("PORT","4381")
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for w in (390,1440,360,820):
        page=browser.new_page(viewport=dict(width=w,height=915),service_workers="block")
        page.set_default_timeout(9000)
        calls,errors=[],[]
        page.on("pageerror",lambda error:errors.append(str(error)))
        page.route("**/api/tour/status",lambda r:r.fulfill(json=dict(gemini=True,login=False)))
        def mock(route):
            body=route.request.post_data_json
            assert body["scope"]=="current"
            calls.append((body["task"],body["video"]))
            item=dict(question="哪個欄位適合作為主鍵？",choices=["姓名","學號","班級"],correct=1,why="學號具有唯一性。",source=0)
            if body["task"]=="map":
                item=dict(topic="主鍵的條件",points=["不能重複","不能留空"],source=0)
            route.fulfill(json=dict(answer="資料列與唯一性",sources=[dict(t=16,title="主鍵",text="字幕依據")],items=[item]))
        page.route("**/api/tour/ai",mock)
        def do(command):page.click('[data-do="'+command+'"]')
        def shot(key):
            page.wait_for_timeout(400)
            assert not errors,errors
            assert page.evaluate("document.documentElement.scrollWidth<=innerWidth"),(key,w)
            if w in (390,1440):page.screenshot(path=out/f'{key}-{w}.png',full_page=True)
        page.goto(url+"/#student")
        page.click('#notebook summary')
        page.fill('#memo textarea','主鍵不能重複 <img onerror=bad>')
        page.click('#write')
        assert page.locator('#saved img').count()==0
        page.click('[data-edit]')
        page.fill('#memo textarea','複習學號與主鍵的關係')
        page.click('#write')
        page.reload()
        assert '複習學號' in page.text_content('#saved')
        page.click('#notebook summary')
        do('ask')
        do('ai:quiz')
        page.check('#answer input[value="0"]')
        page.click('.quiz button.primary')
        assert "0 / 1" in page.inner_text('#score')
        assert "答錯" in page.inner_text('#suggest')
        shot('quiz')
        page.click('#suggest')
        assert page.eval_on_selector('#lesson','v=>v.currentTime>=16')
        page.eval_on_selector('#lesson','v=>v.pause()')
        assert page.eval_on_selector('progress','p=>p.value<40')
        page.check('#answer input[value="1"]')
        page.click(".quiz button.primary")
        assert "1 / 1" in page.inner_text("#score")
        do('ai:map')
        page.wait_for_selector('.branches details')
        do('ai:map')
        assert "分頁快取" in page.inner_text('#answer')
        assert len(calls)==2
        shot('map')
        page.click('#clearCache')
        do('ai:map')
        page.wait_for_selector('.branches details')
        assert len(calls)==3
        with page.expect_download() as download:page.click('#export')
        pdf=out/f'notes-{w}.pdf'
        download.value.save_as(pdf)
        assert pdf.read_bytes().startswith(b'%PDF-1.4')
        page.click('#complete')
        page.click('#suggest')
        page.wait_for_selector('[data-do="pick:1"].current')
        do('ask')
        do('ai:map')
        page.wait_for_selector('.branches details')
        assert calls[-1]==("map",1)
        page.goto(url+'/#short')
        do('draft')
        page.select_option('#seconds','10')
        if w in (390,1440):
            if w==1440:
                voice=out/'voice.wav'
                subprocess.run(['ffmpeg','-loglevel','error','-y','-i','tour/guides/course.mp4','-t','10',str(voice)],check=True)
                page.set_input_files('#movieMaker input',str(voice))
            page.click('#movieMaker button')
            page.wait_for_selector('#movieMaker video:visible',timeout=28000)
            with page.expect_download() as file:page.click('#movieMaker a')
            movie=out/f'lesson-{w}.webm'
            file.value.save_as(movie)
            streams=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-of','json',str(movie)]))['streams']
            assert any(s['codec_type']=='audio' for s in streams)==(w==1440)
            stream=next(s for s in streams if s['codec_type']=='video')
            assert (stream['width'],stream['height'])==(540,960)
            subprocess.run(['ffmpeg','-v','error','-i',str(movie),'-f','null','-'],check=True)
        shot('short')
        print(w,'學習工具通過',flush=True)
        page.close()
    browser.close()
