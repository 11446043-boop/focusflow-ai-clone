# FocusFlow AI 智慧學習平台

**資訊管理系專題 · v1.2.0**　[免登入體驗](#在自己的電腦試用) · [展示部署](docs/online.md) · [前一版受保護系統](docs/v11.md)

想複習「學號為什麼不能重複」，可以直接在逐字稿搜尋「學號」，點時間戳跳回第 16 秒。學生、教師與管理員各有一個體驗入口，不需要帳號、學號或密碼。

![免登入展示首頁](docs/v12/home-1440.png)

## 操作教學影片

選「教學影片」即可播放，下表各連結也可分別下載。每段有實際網頁操作步驟、國語合成旁白與繁體中文 WebVTT 字幕。

|教學|體驗方式|
|---|---|
|[教師上傳影片](tour/guides/upload.mp4)|選擇本機影片並輸入時間與字幕，再用學生視角觀看。檔案不傳到伺服器。|
|[學生觀看課程](tour/guides/course.mp4)|切換主鍵、外鍵教材，播放並續看。|
|[AI 智慧問答](tour/guides/ask.mp4)|展示課內關鍵字擷取原文、來源引用及跨片跳轉，不呼叫 Gemini。|
|[影片時間定位](tour/guides/seek.mp4)|搜尋逐字稿、反白比對及點擊時間。|
|[AI 教學短片](tour/guides/short.mp4)|用原句整理可編輯草稿，下載文字並播放預製配音範例。|
|[LINE 智慧助教](tour/guides/line.mp4)|在頁內模擬綁定、選課與問答，不傳送真實 LINE 訊息。|

![教學播放與繁中字幕](docs/v12/video-1440.png)

## 系統架構

公開站和受保護版為兩個獨立程序。管理員體驗只會變更目前分頁的模擬審核及封存狀態。展示內容使用合成資料，重新整理即重設，僅主題偏好保留在瀏覽器。公開站不讀取資料庫或外部服務憑證。

```mermaid
flowchart LR
  A["訪客瀏覽器"] --> B["online.js 免登入網站"]
  B --> C["MP4、WebVTT、合成教材"]
  A --> D["分頁內的課程、練習與角色狀態"]
  E["授權使用者"] --> F["獨立受保護版 protected.js"]
  F --> G["PostgreSQL、pgvector、帳號權限"]
  F -.-> H["Gemini、LINE、YouTube"]
```

## 在自己的電腦試用

安裝 [Node.js 24 LTS](https://nodejs.org/)，Windows 可在解壓後雙擊 Start-FocusFlow.cmd。其他系統可執行以下指令。

```sh
git clone --single-branch --branch showcase/public-1.1 https://github.com/11446043-boop/focusflow-ai-clone.git
cd focusflow-ai-clone
npm ci
node scripts/tour-local.mjs
```

開啟終端機顯示的本機網址。免登入體驗不需要 Neon、FFmpeg、金鑰或註冊。原本的帳號、課程管理、權限、AI 串接、報表與製片功能保留在獨立版本，需授權環境。隔離帳號實驗室可用 Start-Lab.cmd 或 `node scripts/lab.js --local` 開啟，勿對外公開。

## 驗證

- 安裝 FFmpeg 後執行 `npm test`，涵蓋既有系統、免登入入口、管理隔離、分段播放和影音格式。
- 啟動 `PORT=4381 node online.js` 後執行 `python scripts/tour-test.py`，需 Linux、Chromium 及 Python Playwright。`scripts/guides.py` 可重製教學，另需中文字型和 FFmpeg。
- Docker 使用 `docker build -t ff-preview:1.2 .`。受保護版回歸測試使用 `TEST_TLS=1 bash scripts/check-online.sh`，僅在隔離容器初始化暫存資料庫。

展示分支的舊提交已去識別化，舊報告保留原版本識別碼。請勿上傳真實學生資料、密碼或金鑰。
