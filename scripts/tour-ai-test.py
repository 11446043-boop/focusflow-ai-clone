"""先在本機啟動展示站。攔截所有服務請求，不使用任何外部憑證。"""
from playwright.sync_api import sync_playwright
import os

origin = 'http://127.0.0.1:' + os.environ.get('PORT', '4381')
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for width in (360, 820, 1440):
        page = browser.new_page(viewport={'width':width,'height':860}, service_workers="block")
        page.set_default_timeout(7000)
        errors, calls = [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.route('**/api/tour/status', lambda route: route.fulfill(json=dict(gemini=True,login=True,messaging=True,linked=False)))

        def mock(route):
            data = route.request.post_data_json
            calls.append(data)
            if data['question'] == '額度':
                return route.fulfill(status=429,json=dict(error='測試額度已用完'))
            route.fulfill(json=dict(answer='測試回覆 <img src=x>',sources=[dict(i=1,t=8,title='外鍵',text='模擬引用')]))

        page.route('**/api/tour/ai', mock)

        def click(cmd):
            page.locator('[data-do="'+cmd+'"]').click()

        def wait(expr):
            for _ in range(80):
                if page.evaluate(expr): return
                page.wait_for_timeout(100)
            raise AssertionError(expr)

        def check():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            assert not page.locator('#answer img').count()
            assert not errors, errors

        page.goto(origin+'/#student')
        click('ask')
        for task in ('question','ai:summary','ai:analysis','ai:locate'):
            click(task)
            page.wait_for_selector('#answer article')
            check()
        assert [c['task'] for c in calls] == ['ask','summary','analysis','locate']
        click('source:1:8')
        wait("document.querySelector('#lesson').currentTime>=8")
        click('ask')
        page.fill('#question input','額度')
        page.click('#question button')
        page.wait_for_selector('text=測試額度已用完')
        click('local')
        assert len(calls)==5
        page.goto(origin+'/#teacher')
        page.fill('[name=title]','示範教材')
        page.set_input_files('[name=file]','tour/lesson0.mp4')
        wait("document.querySelector('#preview').videoWidth>0")
        page.fill('textarea','00:02 自訂內容')
        page.click('#upload button')
        click('pick:2')
        click('ask')
        click('ai:summary')
        page.wait_for_selector('#answer article')
        assert calls[-1]['extra']==[]
        page.check('#include')
        click('ai:analysis')
        page.wait_for_selector('#answer article')
        assert calls[-1]['extra']==[dict(title='示範教材',cues=[dict(t=2,text='自訂內容')])]
        page.goto(origin+'/#short')
        page.select_option('#duration','90')
        click('ai:script')
        page.wait_for_selector('#draft textarea')
        assert calls[-1]['duration']==90 and calls[-1]['extra']==[]
        assert '測試回覆' in page.input_value('#draft textarea')
        page.fill('#draft textarea','測試下載')
        with page.expect_download() as output:
            click('save')
        assert output.value.path().read_text()=='測試下載'
        check()
        page.goto(origin+'/#line')
        page.wait_for_selector('a[href="/tour/line/start"]')
        check()
        page.goto(origin+'/#play/1/8')
        wait("document.querySelector('#lesson')?.currentTime>=8")
        check()
        print(width,'雲端操作模擬通過',flush=True)
        page.close()
    browser.close()
