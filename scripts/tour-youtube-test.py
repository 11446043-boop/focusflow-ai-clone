"""離線驗證 YouTube 嵌入網址、授權字幕與跨片引用，沒有連線至 YouTube 或 Gemini。"""
import os
from playwright.sync_api import sync_playwright

origin = 'http://127.0.0.1:' + os.environ.get('PORT', '4381')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for width in [360, 390, 820, 1440]:
        page = browser.new_page(viewport={'width':width,'height':844},service_workers='block')
        page.set_default_timeout(6000)
        errors, calls, frames = [], [], []
        page.on("pageerror",lambda e: errors.append(str(e)))

        def frame(route):
            frames.append(route.request.url)
            route.fulfill(content_type='text/html',body='<p>嵌入網址測試</p>')

        def ask(route):
            data = route.request.post_data_json
            calls.append(data)
            assert data['extra'][0]['cues'][0]['t']==8.25
            assert 'youtu.be' not in str(data)
            route.fulfill(json=dict(answer='測試',sources=[dict(i=2,title='範例',t=8.25,text='內容')]))

        page.route('https://www.youtube-nocookie.com/**',frame)
        page.route('**/api/tour/video/*',lambda r:r.fulfill(json={'title':'範例'}))
        page.route('**/api/tour/status',lambda r:r.fulfill(json={'gemini':True}))
        page.route('**/api/tour/ai',ask)

        def check():
            assert not errors,errors
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert not page.evaluate("Array.from(document.querySelectorAll('input,textarea,button,iframe,select')).some(x=>x.offsetWidth&&x.getBoundingClientRect().right>innerWidth+1)")

        def upload(code,caption=False):
            page.fill('[name=address]','https://youtu.be/'+code+'?si=private')
            if caption:
                page.set_input_files('[name=captions]',{'name':'課程.vtt','mimeType':'text/vtt','buffer':'WEBVTT\n\n00:08.250 --> 00:12.000\n內容'.encode()})
                page.get_by_text('加入並觀看').wait_for()
            page.click('#ytForm button')
            page.wait_for_selector('iframe#lesson')
            assert 'private' not in page.get_attribute('#lesson','src')
            check()

        page.goto(origin+'/#teacher')
        page.click('a[href="#youtube"]')
        page.fill('[name=address]','https://invalid.example.org/watch?v=M7lc1UVf-VE')
        page.click('#ytForm button')
        page.wait_for_selector('#ytError:not(:empty)')
        check()
        upload('AAAAAAAAAAA')
        page.click('[data-do=captions]')
        page.wait_for_selector('#cues a')
        page.click('#cues a')
        upload('M7lc1UVf-VE',True)
        page.click('[data-do=captions]')
        page.click('.cue')
        assert 'start=8&autoplay=1' in page.get_attribute('#lesson','src')
        assert 't=8s' in page.get_attribute('#external','href')
        page.click('[data-do=ask]')
        page.click('[data-do="ai:analysis"]')
        assert not calls
        page.check('#include')
        page.click('[data-do="ai:analysis"]')
        page.wait_for_selector('#answer article')
        assert calls[0]['video']==2
        check()
        page.click('#answer button')
        page.wait_for_selector('iframe[src*="M7lc1UVf-VE"][src*="start=8"]')
        assert any('M7lc1UVf-VE' in src and 'start=8' in src for src in frames)
        page.goto(origin+'/#youtube')
        upload('M7lc1UVf-VE',True)
        assert page.locator('[data-do^="pick:"]').count()==4
        check()
        page.close()
        print(width,'YouTube 嵌入及授權字幕模擬通過',flush=True)
    browser.close()
