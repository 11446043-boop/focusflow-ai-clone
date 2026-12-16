"""使用本機免登入展示站的實際操作畫面與合成國語旁白製作六段教學。"""
from playwright.sync_api import sync_playwright
import json, tempfile, subprocess, pathlib, os

def record(page, tmp):
    out=pathlib.Path('tour/guides')
    page.set_default_timeout(5000)
    page.on('pageerror',lambda e: print(e,flush=True))
    page.goto('http://127.0.0.1:'+os.environ.get('PORT','4381'))
    for name,role,steps in [
        ('upload','teacher',[
            ('首頁點選教師，開啟展示課程。','.role.c1',None),
            ('填入影片名稱，從裝置選擇教材。','[name=file]',lambda: page.fill('[name=title]','外鍵練習')),
            ('檔案只在本機預覽，不會傳到雲端。','#preview',lambda: page.set_input_files('[name=file]','tour/lesson1.mp4')),
            ('每行先寫時間，再輸入字幕。','textarea',lambda: page.fill('textarea','00:00 外鍵的用途\n00:08 參照資料表')),
            ('按加入展示課程，切換學生視角。','#upload button',None),
            ('清單出現教材後，就能播放。','[data-do="pick:2"]',lambda: page.click('#upload button'))
        ]),
        ('course','student',[
            ('點選學生，進入資料庫管理課程。','.role.c0',None),
            ('上方可切換主鍵和外鍵教材。','.tabs',None),
            ('點播放鍵，開始觀看課程。','#lesson',lambda: page.locator('#lesson').evaluate('v=>v.play()')),
            ('右側逐字稿提供每一段的時間。','#cues',None),
            ('切換教材後，可回到上次位置。','[data-do=resume]',lambda: (page.click('[data-do="pick:1"]'),page.click('[data-do="pick:0"]')))
        ]),
        ('ask','student',[
            ('點選學生，進入課程。','.role.c0',None),
            ('開啟智慧問答。','[data-do=ask]',None),
            ('展示版擷取課內原文，未連線雲端模型。','#ask',lambda: page.click('[data-do=ask]')),
            ('輸入問題，或直接點選範例。','[data-do=question]',lambda: page.fill('#question input','什麼是外鍵？')),
            ('點答案下方的影片來源。','#answer button',lambda: page.click('#question button')),
            ('播放器會切換到外鍵影片。','#lesson',lambda: page.locator('#answer button').first.click())
        ]),
        ('seek','student',[
            ('點選學生，開啟影片教材。','.role.c0',None),
            ('在逐字稿搜尋欄輸入關鍵字。','#search',None),
            ('搜尋學號，確認反白的詞彙。','mark',lambda: page.fill('#search','學號')),
            ('點擊十六秒的字幕列。','.cue',None),
            ('播放器會從指定秒數繼續播放。','#lesson',lambda: page.click('.cue'))
        ]),
        ('short','teacher',[
            ('點選教師進入課程。','.role.c1',None),
            ('選擇教學短片。','a[href="#short"]',None),
            ('展示版使用教材原句整理分鏡。','[data-do=draft]',lambda: page.click('a[href="#short"]')),
            ('調整旁白，下載文字草稿。','#draft',lambda: page.click('[data-do=draft]')),
            ('右側是預製短片，搭配配音與字幕。','#recap',lambda: page.locator('#recap').evaluate('v=>v.play()')),
            ('可下載範例影片，草稿不會改變成片。','a[download]',None)
        ]),
        ('line','student',[
            ('從學生課程進入助教。','.role.c0',None),
            ('點右上角的通訊助教。','a[href="#line"]',None),
            ('模擬綁定，不會連接真實帳號。','[data-do=link]',lambda: page.click('a[href="#line"]')),
            ('選擇資料庫管理。','[data-do=select]',lambda: page.click('[data-do=link]')),
            ('點選範例問題，或輸入私訊。','[data-do=askline]',lambda: page.click('[data-do=select]')),
            ('點來源時間，返回對應影片。','#chat article button',lambda: page.click('[data-do=askline]')),
            ('核對原始教材，完成模擬問答。','#lesson',lambda: page.locator('#chat article button').first.click())
        ])]:
        page.goto(page.url.split('#')[0]+'#home')
        page.reload()
        page.wait_for_selector('.hero')
        audio=tmp/'voice.raw'
        times=json.loads(subprocess.check_output(['node','scripts/voice.mjs',str(audio)],input=json.dumps([s[0] for s in steps]).encode()))
        clock=0
        def stamp(t):return '00:%02d:%02d.000'%(t//60,t%60)
        vtt='WEBVTT\n\n'
        for i,((caption,selector,act),duration) in enumerate(zip(steps,times)):
            if i==1:page.click('.role[href="#'+role+'"]')
            if act:act()
            target=page.locator(selector).first
            target.wait_for()
            target.scroll_into_view_if_needed()
            page.wait_for_timeout(380)
            target.evaluate("el=>{el.style.outline='4px solid #ee8055';el.style.outlineOffset='3px'}")
            vtt+=f'{stamp(clock)} --> {stamp(clock+duration)}\n{caption}\n\n'
            for frame in range(duration):
                if frame and page.locator('video').count():
                    page.locator('video').first.evaluate("v=>{if(!v.paused)v.currentTime=Math.min(v.duration,v.currentTime+.8)}")
                page.screenshot(path=tmp/f'{clock+frame:03d}.png')
            target.evaluate("el=>el.style.outline=''")
            clock+=duration
        (out/(name+'.vtt')).write_text(vtt.rstrip()+'\n',encoding='utf8')
        subprocess.run(['ffmpeg','-y','-loglevel','error','-framerate','1','-i',str(tmp/'%03d.png'),'-f','s16le','-ar','22050','-ac','1','-i',str(audio),'-t',str(clock),'-vf','fps=12,format=yuv420p','-c:v','libx264','-threads','2','-preset','veryfast','-crf','20','-c:a','aac','-movflags','+faststart',str(out/(name+'.mp4'))],check=True)
        print(name,clock,flush=True)

with sync_playwright() as pw, tempfile.TemporaryDirectory() as d:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    record(browser.new_page(viewport={'width':1280,'height':800}),pathlib.Path(d))
    browser.close()
