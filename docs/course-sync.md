# v1.7.0 公開課程同步與部署驗收

本版在 `feature/v1.7-course-sync` 進行驗收。只以 `showcase/public-1.1` 作為候選版本的合併目標。報告期間請維持 v1.6.1。合併可能觸發 Render 自動部署，環境變數變更也可能使展示站重啟。以下線上步驟請在確認可切換版本後執行。

## 一次性設定

1. 登入 [Neon](https://console.neon.tech/)，進入**既有獨立展示專案**。到 SQL Editor 確認分支、主機及資料庫 `focusflow_showcase`，執行 `SELECT current_database(), current_user;`。同名不代表正確的專案，請核對專案名稱。請勿對原站或正式資料庫執行以下操作。
2. 由展示庫擁有者執行下方第一行建立專用角色，再執行 [sql/tour-catalog.sql](../sql/tour-catalog.sql) 全文。若角色已存在，先核對第二段查詢，確認無額外權限、未加入其他角色且未用於其他服務，再略過第一行。不要透過控制台建立具管理權限的角色。

   ```sql
   CREATE ROLE ff_tour_catalog LOGIN NOINHERIT;
   SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls,
          (SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid) AS memberships
     FROM pg_roles r WHERE rolname='ff_tour_catalog';
   ```

   布林欄位都應為 false 且 memberships 等於 0。腳本有資料庫名稱保護、交易與唯一索引。只新增一張表及其索引、權限，不遷移或刪除先前課程。應用程式不會在啟動時執行腳本。
3. 在 Neon 的 Roles 為**新角色**設定隨機密碼。Connect 選該角色與 `focusflow_showcase`，保留 TLS 連線參數。可用 pooled 連線。只在 [Render](https://dashboard.render.com/) 的 **focusflow-ai-showcase → Environment** 新增 `TOUR_CATALOG_DATABASE_URL` 儲存該連線字串。請勿把密碼、連線字串或身分識別碼貼到對話、儲存庫、截圖或日誌。既有金鑰、計量連線和正式站設定都不必替換。
4. 核准版本切換後，依 [展示站設定](online.md) 確認使用同一個 HTTPS 網址、Free、Docker 與原有 LINE 設定。LINE Login 與 Messaging API 必須在同一個 Provider。檢查 `/api/health` 回傳 1.7.0，再看 `/api/tour/catalog` 回傳 configured 為 true。後者才會讀取目錄。未設定展示庫時，網站保留兩部內建影片並關閉發布。設定錯誤時，課程同步回報 503，內建播放和健康檢查可繼續運作。
5. 在展示站進入「學生 → LINE 助教 → 使用 LINE 登入」，展開「申請課程管理權限」。自行確認是要授權的本人帳號。只有站方可將 43 字元的識別碼新增到 Render 展示站的 `TOUR_PUBLISHER_HASHES`，多位管理者用半形逗號分隔。這是 LINE 使用者識別碼的 SHA-256 摘要，採 base64url 編碼。不得收集或授權來路不明的識別碼。保留空值即關閉所有發布、下架操作。移除該值並套用設定就能撤銷權限。
6. 設定套用後重新登入。登入最長一小時，重啟後需重新登入，請在**匯入影片之前**登入，避免離開網頁時失去私人的分頁教材。只知道識別碼無法登入。免登入展示角色及模擬綁定不能發布。

## 教師與學生驗收

- 教師選「匯入 YouTube」。可附上有權公開的字幕。按「加入並觀看」後先用手機開啟「公開課程」，應看不到這部新教材。回教師頁「發布管理」，確認影片、勾選授權及選擇是否一併公開字幕，再確認發布。公開標題及影片代碼能讓所有訪客取得連結，請勿發布私人或未公開的影片。未勾選字幕時，字幕只留在教師分頁。
- 學生從首頁或學生頁進入「公開課程」，重新整理清單或切回清單分頁。確認影片編號、播放、授權字幕與跳轉。重新整理後再用另一台裝置查詢相同編號。跨裝置同步範圍是公開清單、影片識別碼和選擇公開的字幕。筆記、進度、成績、暫存檔案及未發布匯入內容仍留在原裝置。
- 學生先完成 LINE 登入，再私訊官方帳號「課程」，每頁 8 部。按快速回覆或輸入「選片 影片編號」。可用「課程 2」翻頁、「段落 2」切換長字幕分析段落。「提問 什麼是索引」、「摘要」、「心智圖」、「測驗」、「答案 1」、「定位 索引」可逐項測試。點回覆中的連結回看該片。未選片時的提問沿用內建教材。
- 每次分析一段，最多 100 句、6000 字。有字幕時依時間定位。無字幕時使用 Gemini 公開影片分析，時間為估計值，LINE 等待影音分析最長 35 秒。若影片無法存取或超時，請改附授權字幕。網站與 LINE 共用既有每日及每分鐘限制，預設每人每分鐘 4 次、全站每分鐘 8 次、每日 20 次，既有較低設定仍生效。請分批驗收，不要自動重試。若需跨重啟保留計量，沿用獨立的 `TOUR_QUOTA_DATABASE_URL`，詳見 [原計量設定](online.md)。只使用未開啟計費的專案。
- 下架前先用未登入及一般 LINE 帳號確認沒有管理按鈕。管理者到公開課程點「下架課程」後確認。重新查詢清單、舊連結、原 LINE 選片及舊分析請求，應無法再取得該教材。已傳送到裝置的內容、已發送的訊息及 YouTube 原站影片無法追回。資料庫保留下架紀錄，同片再發布使用新編號，編號可能跳號。

## 測試與回復

```sh
npm ci
npm test
bash scripts/check-catalog.sh
python3 scripts/tour-catalog-test.py
docker build -t ff-preview:1.7 .
bash scripts/check-tour.sh
```

使用 Node.js 24、FFmpeg、Docker、OpenSSL、Python Playwright 與 Linux Chromium。資料庫腳本使用隔離的 PostgreSQL 16 暫存容器。瀏覽器腳本只監聽本機 HTTPS，使用臨時憑證與 PGlite。兩者不讀取既有 Neon 憑證。自動測試使用合成教材與模擬的外部服務回覆，仍需實測真實 LINE、Gemini、YouTube、Neon 與 Render。

若上線驗收失敗，先停止新發布。可在展示站 Events 回復至上次已驗證的 v1.6.1 部署，保留新表與原有環境設定，不刪除任何資料。回復期間新目錄不會顯示。請勿重設 main 或強制推送。
