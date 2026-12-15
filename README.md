# FocusFlow AI 智慧學習平台

第二階段保留 YouTube 影片、手動逐字稿、語意搜尋、Gemini 問答與時間戳回放。示範帳號沒有密碼，僅限私人環境及測試教材。正式帳號功能尚未提供。

## 安裝與驗證

請在專案根目錄使用 Node.js 24（最低 22）。使用鎖定檔安裝。

```sh
npm ci
npm test
node --check public/app.js
DEMO_LOGIN=true npm start
```

開啟本機 3000 連接埠。選教師角色，貼上 YouTube 連結。如果影片沒有可用字幕，可每行輸入時間及文字，例如「00:00 課程簡介」和「00:45 機器學習」。時間須遞增，支援時、分、秒。重複新增同一影片會遭拒絕。

測試會建立暫存檔及獨立的 PGlite 資料庫，透過本機 PostgreSQL 通訊協定測試 pgvector。測試不使用正式資料庫或外部 AI 服務。

## 環境設定

由平台注入環境變數，或參考 .env.example 在本機建立不受 Git 追蹤的 .env。若使用後者，以 `node --env-file=.env server.js` 啟動，以 `node --env-file=.env db.js migrate` 等指令操作資料庫。npm 指令本身不會自動載入 .env。

| 名稱 | 用途 |
| --- | --- |
| NODE_ENV | development、test 或 production |
| PORT | 預設 3000 |
| DATABASE_URL | PostgreSQL 連線網址。遠端使用完整 TLS 憑證驗證。請使用與憑證相符的主機名稱及受信任的憑證鏈 |
| DATA_FILE | 未指定資料庫時的本機檔案，預設 data/videos.json |
| JWT_SECRET | 至少 32 個字元，請用密碼管理器產生高熵隨機值。開發時省略會在每次啟動時重新產生 |
| DEMO_LOGIN | 私人開發時可設 true。正式環境必須關閉 |
| GEMINI_API_KEY | 選填。未提供時使用關鍵字搜尋，問答只顯示片段 |
| EMBED_MODEL、GEN_MODEL | 預設 gemini-embedding-001、gemini-2.5-flash。向量維度固定 768 |

不要提交密鑰、連線網址、學生資料或備份。啟用 Gemini 會將提問及相關教材傳送至服務供應商。請先確認教材授權及個資處理方式。既有無向量紀錄仍採關鍵字搜尋，不會自動重建索引。

## 建立資料庫及轉移資料

1. 建立獨立 PostgreSQL 測試資料庫，確認供應商支援 pgvector。請資料庫管理員先啟用 vector 擴充套件，或讓遷移帳號具備建立權限。執行網站的帳號僅需讀寫必要資料表的權限。
2. 先停止舊系統的新增作業，從原主機取得完整的 data/videos.json，另存受保護的異地副本。使用暫存磁碟時，必須在重新部署前取得檔案。不要用空白檔代替遺失的原檔。
3. 在執行遷移的環境安全設定 DATABASE_URL。確認目標是測試資料庫後依序執行下列指令。

```sh
npm run db -- migrate
npm run db -- import data/videos.json
npm run db -- backup
```

遷移建立 ff_migrations、ff_videos、ff_segments。版本 001 採 SHA-256 校驗，已套用的檔案請勿修改。影片原始欄位和完整向量保存在 JSON 欄位，另以 vector(768) 執行餘弦距離排序。現階段採單影片精確搜尋。

匯入先將來源文字備份，再驗證結構，於單一交易內寫入並逐筆比對。相同資料可重跑，同一 ID 不同內容會取消整批寫入。舊字幕不會自動改寫，格式不相容時請保留原檔並在副本上處理。核對來源與目標的影片、片段筆數、原文、向量、搜尋及播放時間後再決定是否切換。請保留原主機資料與備份，若切換後有新資料，回復前須先備份及核對差異。

## 備份與復原

`npm run db -- backup` 匯出目前儲存後端的所有影片、字幕和向量。輸出為 backups 目錄下具 SHA-256 校驗碼的 JSON 檔。備份未加密，校驗碼用來偵測意外損壞，無法證明來源。請另存至有存取限制且加密的異地空間。這是應用程式資料備份，不含帳號權限或整個 PostgreSQL 叢集。建議另外啟用供應商的定期備份。

復原時優先使用全新的測試資料庫，設定其 DATABASE_URL，先執行 migrate，再將下方路徑換成實際備份。

```sh
npm run db -- restore backups/備份檔名.json
```

未設定 DATABASE_URL 的開發環境可指定新的 DATA_FILE 來復原至本機。復原只補入缺少的影片，相同內容略過，衝突則停止。若既有檔案損壞，請保留它並改用新目標。切勿直接覆蓋唯一副本。資料量較大時需留意匯出及匯入會把完整資料載入記憶體。

## Render 與健康檢查

render.yaml 使用 Node.js 24、npm ci --omit=dev 和 node server.js。需另外提供已遷移的 DATABASE_URL，JWT_SECRET 由平台產生。正式環境拒絕啟用示範角色，現階段無法在正式模式登入，請勿直接切換現有展示站。若使用獨立私人展示站，請使用開發模式、獨立資料庫與外層存取限制。

GET /api/health 會檢查資料儲存可讀性。正常為 200，故障為 503。此端點不代表 Gemini 或 YouTube 可用。服務未通過檢查時先確認資料庫連線、TLS、權限與遷移版本。正式環境不會自動降級至本機 JSON。應用程式限制每個來源每分鐘 120 次 API 呼叫，計數只在單一執行個體有效。
