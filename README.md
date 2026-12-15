> **v1.0.0 操作入口**　[安裝、展示、系統架構與驗收](docs/guide.md)。完整功能需 Node.js 24、FFmpeg（含 ffprobe）、PostgreSQL 與 pgvector。隔離版以記憶體資料庫代替外部服務。正式部署須先完成 001 至 010 遷移，舊版 render.yaml 未保證提供 ffprobe，請參閱 Docker 說明。

# FocusFlow AI 智慧學習平台

第五階段 0.5.0 新增品牌首頁、三角色儀表板、影片與助教分區、深淺主題及資料庫封面。請參閱[介面規範、驗收與備份報告](docs/phase-5.md)。

第四階段加入課程、修課名單與教材授權，保留 YouTube 影片、手動逐字稿、語意搜尋、Gemini 問答與時間戳回放。示範帳號沒有密碼，僅限私人環境及測試教材。正式帳號使用 PostgreSQL，無法使用示範登入。

## 第四階段課程管理

請參考 [課程操作、資料庫關聯與驗收紀錄](docs/phase-4.md)。執行 `npm run db -- migrate` 會依序檢查 001、002、003、004，保留舊影片並預設不指派課程。管理員可在「全站課程」分配舊教材。學生只能讀取已發布、未封存且已核准修課的課程。課程功能需要 PostgreSQL，可使用下方的隔離站體驗。

## 正式帳號與權限

首次安裝請在根目錄執行 `npm ci`。以下指令預設由主機安全注入設定。任何憑證都不要寫在命令列、原始碼或版本庫中。

1. 備份完整資料庫後，在獨立測試資料庫設定 DATABASE_URL，執行 `npm run db -- migrate`。既有 001 會核對校驗碼，002 建立 ff_users、ff_sessions、ff_resets、ff_audit，不會改寫影片。使用正式環境時，保留第二階段的 JWT_SECRET 設定並關閉 DEMO_LOGIN。
2. 在受控的初始化工作中提供 ADMIN_CODE、ADMIN_EMAIL 和 ADMIN_PASSWORD，執行 `npm run admin`。這個指令只能建立首位管理員，完成後移除三個初始化變數。請在開放註冊前完成此步驟。
3. 啟動 `npm start`，選「管理員登入」。一般註冊僅有學生與教師申請。教師待審或退回時只有學生權限。審核人須透過校方資料核對身分，系統未串接校務系統或驗證信箱所有權。核准、改變角色、啟用或停用會撤銷該使用者的登入與重設連結。網站不開放授予管理員權限。
4. 重設密碼需由部署平台提供 SMTP_URL（smtps 安全連線）、MAIL_FROM 及 APP_URL（完整 HTTPS 網站來源）。連結有效 20 分鐘，限使用一次。未設定時會提示聯絡管理員。登入失敗五次鎖定 15 分鐘，工作階段最長 12 小時，變更密碼會登出所有裝置。
5. 帳號登入使用 HttpOnly、SameSite=Strict Cookie，正式環境加上 Secure。寫入請求需要相同來源、JSON 與 X-FocusFlow 標頭。個人中心可變更顯示名稱及密碼，編號與信箱唯讀。操作紀錄顯示最近 100 筆。教師僅能管理受指派的課程。正式站與本機示範站請使用不同的資料來源。

**備份範圍**　原有 `npm run db -- backup` 僅保存教材，未包含帳號與稽核資料。正式使用前請另啟用 PostgreSQL 完整加密備份並在隔離資料庫演練復原。復原後撤銷舊工作階段與密碼重設連結。

## 隔離測試站

透過環境變數提供 LAB_PASSWORD（12 至 128 個字元的獨立測試密碼），執行 `npm run lab`。也可在 Bash 使用下列指令避免密碼出現在歷史紀錄。

```bash
read -rsp '輸入隔離站測試密碼：' LAB_PASSWORD
export LAB_PASSWORD
npm run lab
unset LAB_PASSWORD
```

依終端機顯示的本機網址開啟測試站。十個合成帳號共用該次測試密碼，亦可用編號加上 @example.invalid 登入。只有 a01 使用管理員入口。測試站使用記憶體內的 PGlite，停止後資料不保留，與正式資料庫、SMTP、Gemini 隔離。使用 Ctrl+C 結束。

| 編號 | 身分 | 驗證重點 |
| --- | --- | --- |
| s01 | 已修課學生 | 三門課程及個人中心 |
| s02 至 s04 | 學生 | 不同修課名單 |
| s05 | 待審學生 | IM301 加入申請 |
| s06、s07 | 未修課學生 | 邀請碼與 CSV 匯入 |
| t01 | 已核准教師 | 教材與影片管理 |
| t02 | 待審教師 | 核准前僅有學生權限 |
| a01 | 管理員 | 使用者、教師審核、操作紀錄 |

角色介面截圖位於 [docs/screenshots](docs/screenshots)。圖示採用 Lucide，授權見 [授權文件](public/lucide-LICENSE.txt)。

## 本機示範與驗證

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

遷移建立 ff_migrations、ff_videos、ff_segments。版本 001 採 SHA-256 校驗，已套用的檔案請勿修改。影片原始欄位和完整向量保存在 JSON 欄位，另以 vector(768) 執行餘弦距離排序。支援單影片與同一課程跨影片檢索。

匯入先將來源文字備份，再驗證結構，於單一交易內寫入並逐筆比對。相同資料可重跑，同一 ID 不同內容會取消整批寫入。舊字幕不會自動改寫，格式不相容時請保留原檔並在副本上處理。核對來源與目標的影片、片段筆數、原文、向量、搜尋及播放時間後再決定是否切換。請保留原主機資料與備份，若切換後有新資料，回復前須先備份及核對差異。

## 完整 PostgreSQL 備份與復原

升級 004 前先製作完整資料庫備份。請使用供應商的加密快照與異地備份，或由具權限的維運者使用與來源伺服器相容的 PostgreSQL 用戶端。下列指令使用預先設定的 libpq 服務名稱與受保護的密碼檔，請勿將密碼或連線網址放在命令列。來源服務為 ff_source，ff_restore 必須指向全新、空白且隔離的測試資料庫，須支援相同版本的 vector 擴充套件。這是維運說明，尚未在外部服務演練。

```bash
set -e
umask 077
mkdir -p backups
folder=$(mktemp -d backups/full-XXXXXXXX)
PGSERVICE=ff_source pg_dump --format=custom --file="$folder/platform.dump"
sha256sum "$folder/platform.dump" > "$folder/checksum"
sha256sum --check "$folder/checksum"
pg_restore --list "$folder/platform.dump"
PGSERVICE=ff_restore pg_restore --dbname='service=ff_restore' --no-owner --no-privileges --exit-on-error --single-transaction "$folder/platform.dump"
```

不要使用清除目標的選項。此備份包含課程、自訂封面、帳號、向量、修課、邀請與稽核等應用資料及序列，不包含 PostgreSQL 叢集角色、外部影片或平台環境變數。請另行管理角色與授權，並將備份加密後移至受限的異地儲存空間。復原後先比對遷移校驗碼、各表筆數、課程關聯、封面內容與大小、舊影片原文與向量、申請狀態及權限測試。在隔離環境重新設定最小權限、使舊工作階段與重設連結失效、停用舊邀請碼後，再評估切換。正式資料不可直接拿來當示範帳號測試。保留原庫及還原前後的差異紀錄。

## 教材備份與復原

本段工具不備份課程、帳號、修課關聯或管理紀錄，無法取代完整 PostgreSQL 備份。

`npm run db -- backup` 匯出目前儲存後端的所有影片、字幕和向量。輸出為 backups 目錄下具 SHA-256 校驗碼的 JSON 檔。備份未加密，校驗碼用來偵測意外損壞，無法證明來源。請另存至有存取限制且加密的異地空間。這是應用程式資料備份，不含帳號權限或整個 PostgreSQL 叢集。建議另外啟用供應商的定期備份。

復原時優先使用全新的測試資料庫，設定其 DATABASE_URL，先執行 migrate，再將下方路徑換成實際備份。

```sh
npm run db -- restore backups/備份檔名.json
```

未設定 DATABASE_URL 的開發環境可指定新的 DATA_FILE 來復原至本機。復原只補入缺少的影片，相同內容略過，衝突則停止。若既有檔案損壞，請保留它並改用新目標。切勿直接覆蓋唯一副本。資料量較大時需留意匯出及匯入會把完整資料載入記憶體。

## Render 與健康檢查

render.yaml 使用 Node.js 24、npm ci --omit=dev 和 node server.js。需另外提供已遷移的 DATABASE_URL，JWT_SECRET 由平台產生。正式環境拒絕啟用示範角色，切換前請先備份、執行遷移並建立首位管理員。若使用獨立私人展示站，請使用開發模式、獨立資料庫與外層存取限制。

GET /api/health 會檢查資料儲存可讀性。正常為 200，故障為 503。此端點不代表 Gemini 或 YouTube 可用。服務未通過檢查時先確認資料庫連線、TLS、權限與遷移版本。正式環境不會自動降級至本機 JSON。應用程式限制每個來源每分鐘 120 次 API 呼叫，計數只在單一執行個體有效。
