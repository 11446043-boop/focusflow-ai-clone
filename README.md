# FocusFlow AI 智慧學習平台

**資訊管理系專題 · v1.7.0**　[免登入體驗](#在自己的電腦試用) · [展示部署](docs/online.md) · [前一版受保護系統](docs/v11.md)

想複習「學號為什麼不能重複」，可以直接在逐字稿搜尋「學號」，點時間戳跳回第 16 秒。學生、教師與管理員各有一個體驗入口，不需要帳號、學號或密碼。

![免登入展示首頁](docs/v12/home-1440.png)

## v1.7 網站與 LINE 公開課程

教師匯入 YouTube 後預設只在分頁預覽。通過 LINE 登入且獲站方授權的管理者，可選擇發布影片或一併公開授權字幕。學生在「公開課程」或 LINE 私訊「課程」取得同一份清單，使用固定編號選片。下架後舊編號失效。跨裝置共用目錄需要獨立的 Neon 展示庫。

[設定與驗收步驟](docs/course-sync.md) · [展示庫 SQL](sql/tour-catalog.sql)

## 學習工具

1. 點選「學生」，挑選教材。在「智慧問答」按「智慧測驗」或「心智圖」。這兩項需要後端 Gemini 設定。匯入教材請先同意傳送所選來源。題目與心智圖使用目前影片，點「回看」可跳回來源。AI 推論可能有誤，請核對教材。
2. 送出答案即可看到成績、解析及複習時間。影片下方會依序推薦錯題、續看位置與下一部尚未完成的影片。這是依據本機紀錄的規則推薦。觀看比例合併實際播放過的區間，跳過不算，重播不重複計算。觀看達 95% 或手動標記完成就會推薦下一部。YouTube 使用手動完成及最後一次定位，無法讀取實際觀看比例。
3. 展開「時間筆記」新增、編輯、刪除或跳轉。一般影片記錄當前時間，YouTube 記錄最後定位時間。按「匯出學習 PDF」下載 A4 圖像式 PDF，含本片進度、筆記、最近一次成績與當前分析文字，可離線閱讀。單片最多 100 則筆記，每則 1200 字。
4. 內建影片與 YouTube 的紀錄存在此瀏覽器。私人 YouTube 匯入在重新整理後要重新加入同一影片才看得到。自行選取的本機檔案與其紀錄只在目前分頁保留。共用電腦離開前，請逐片按「清除本片紀錄」。筆記與成績不傳到伺服器，沒有跨裝置同步。
5. 相同影片、字幕範圍、問題與任務的成功回覆只在本分頁快取 15 分鐘，最多 20 筆。命中時標示「分頁快取」，不再呼叫 Gemini。按「清除分析快取」或重新整理可清除，不會移除筆記。
6. 在教師「AI 教學短片」選來源影片，再用「本片字幕草稿」或 Gemini 草稿，編輯文字後選擇 10、30、60 或 90 秒。可加上有權使用的配音檔，按「製作直式短片」並保持分頁在前景。使用支援 Canvas 與 MediaRecorder 的新版瀏覽器，預覽後下載 540 × 960 的 WebM 或 MP4。輸出為動態文字卡，未提供配音時無聲，不會下載或剪取 YouTube 原片。
7. 連結 LINE 後，可私訊「課程」、依清單輸入「選片 編號」，再用「提問 關鍵字」、「定位 關鍵字」、「摘要」、「心智圖」或「測驗」。使用快速回覆或輸入「答案 1」提交，依回覆的來源連結複習。可用於已發布的課程，不連接個人筆記。LINE 測驗僅在本次連結期間保留目前一題。

## YouTube 與授權字幕

教師 → 匯入 YouTube → 貼上影片網址，可選填標題、上傳 SRT、VTT、TXT，或貼上有時間的逐字稿，然後按「加入並觀看」。支援一般影片、短網址、Shorts 和直播連結。請使用允許嵌入且獲授權的教材。若影片限制播放，可用「前往 YouTube 觀看」。

影片使用 YouTube 隱私權強化模式。只取影片識別碼，透過官方 oEmbed 辨識標題及頻道。智慧問答預設僅使用目前影片；若有授權字幕，可選擇字幕範圍（每段最多 100 句、6000 字），沒有字幕則可嘗試 Gemini 公開 YouTube 影音輸入。必須勾選同意傳送所選來源，不會改用內建教材。影音分析時間戳是 AI 估計，需回看核對；讀取失敗時請手動補上授權字幕。YouTube 的接續觀看以最後選取的字幕時間為準，播放器依整秒及影片關鍵影格定位。重新整理將清除本分頁的私人匯入資料，已發布的教材可從公開課程重新開啟。

## 雲端助教

學生選「智慧問答」可提問、摘要本片、分析當前影片內容、定位片段，再按來源時間跳轉。教師選「AI 教學短片」並選擇來源影片，可由 Gemini 產生 30、60 或 90 秒分鏡，編輯後下載文字。右側保留預製短片範例，自己的成品會顯示在草稿下方。LINE 登入為自願選項，不授予後台權限；LINE 官方帳號可使用內建與已發布課程，不讀取分頁中的私人影片。

### YouTube 影音與字幕相容性

- [Gemini 影片理解](https://ai.google.dev/gemini-api/docs/video-understanding#youtube)：公開 YouTube 網址輸入為預覽功能，官方文件列免費方案每日 YouTube 影片輸入最多 8 小時，實際可用性依模型、地區、帳號及額度而異。沿用既有伺服器端 Gemini 模型（預設 gemini-3.1-flash-lite）與限額，不切換付費模型、不自動重試。影音證據不足時拒絕呈現生成答案。
- [Gemini 價格與免費方案](https://ai.google.dev/gemini-api/docs/pricing)：請使用未開啟計費的免費 API 專案。站點無法自行查證 API 專案計費狀態，不代為升級。
- [官方字幕下載 API](https://developers.google.com/youtube/data/reference/rest/v3/captions/download)：必須有 OAuth 字幕編輯權限。可選由站方在 **展示服務**設定 `TOUR_PUBLIC_CAPTION_IDS`（已授權公開影片 ID，逗號分隔）與 `TOUR_YOUTUBE_CAPTION_TOKEN`（伺服器端 OAuth access token），系統只對白名單內且確認公開的影片下載官方字幕。未設定、權杖失效或無權限時不下載，改用公開影音分析或手動匯入。不使用爬蟲或第三方付費字幕服務。這次升級不變更任何環境變數。

[設定 Gemini、每日上限、LINE Login 與官方帳號](docs/online.md)。未設定金鑰時仍可使用本機搜尋。設定後如雲端失敗會顯示原因，仍可自行點選本機功能。

## 操作教學影片

下列六部影片保留 v1.2 本機模式的操作示範。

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

公開站和受保護版為兩個獨立程序。管理員體驗只會變更目前分頁的模擬審核及封存狀態。重新整理會重設角色練習和匯入清單，主題偏好及部分學習紀錄保留在瀏覽器。公開站只使用後端設定的展示服務，選用的計量資料表只記日期與次數。

```mermaid
flowchart LR
  A["訪客瀏覽器"] --> B["online.js 免登入網站"]
  B -.-> I["Gemini、LINE 與選用的展示額度計量"]
  B --> J["Neon 展示庫 · 公開課程與下架紀錄"]
  B --> C["MP4、WebVTT、合成教材"]
  A --> D["分頁內的課程、練習與角色狀態"]
  E["授權使用者"] --> F["獨立受保護版 protected.js"]
  F --> G["PostgreSQL、pgvector、帳號權限"]
  F -.-> H["Gemini、LINE、YouTube"]
```

## 在自己的電腦試用

安裝 [Node.js 24 LTS](https://nodejs.org/)，Windows 可在解壓後雙擊 Start-FocusFlow.cmd。其他系統可執行以下指令。

```sh
git clone --single-branch --branch feature/v1.7-course-sync https://github.com/11446043-boop/focusflow-ai-clone.git
cd focusflow-ai-clone
npm ci
node scripts/tour-local.mjs
```

開啟終端機顯示的本機網址。免登入體驗不需要 Neon、FFmpeg、金鑰或註冊。原本的帳號、課程管理、權限、AI 串接、報表與製片功能保留在獨立版本，需授權環境。隔離帳號實驗室可用 Start-Lab.cmd 或 `node scripts/lab.js --local` 開啟，勿對外公開。

## 驗證

- 安裝 FFmpeg 後執行 `npm test`，涵蓋既有系統、免登入入口、管理隔離、分段播放和影音格式。
- 啟動 `PORT=4381 node online.js` 後執行 `python scripts/tour-test.py`，需 Linux、Chromium 及 Python Playwright。`scripts/guides.py` 可重製教學，另需中文字型和 FFmpeg。
- 展示站以 `docker build -t ff-preview:1.7 .` 建置，再以 `bash scripts/check-tour.sh` 測試兩種實際啟動方式。受保護版先執行 `docker build --target protected -t ff-protected:1.4 .`，回歸測試使用 `TEST_TLS=1 bash scripts/check-online.sh`，僅在隔離容器初始化暫存資料庫。

舊報告保留原版本識別碼。請勿上傳真實學生資料、密碼或金鑰。
