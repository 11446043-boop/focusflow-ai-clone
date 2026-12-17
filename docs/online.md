# FocusFlow AI v1.7.0 展示站設定

請先閱讀 [公開課程同步與部署驗收](course-sync.md)。候選分支尚未核准時請勿切換服務或變更環境。

## Render 部署與驗收

1. 在 [Render](https://dashboard.render.com/) 只選 **focusflow-ai-showcase**。確認分支為 `showcase/public-1.1`、Free、Docker、Docker Command 為 `node online.js` 或使用映像檔預設指令，Health Check Path 為 `/api/health`。不要修改 main、原本網站或正式資料庫。
2. 先在 [Google AI Studio](https://aistudio.google.com/api-keys) 確認金鑰所屬專案為免費層，未啟用付費；若無法確認，先停止部署。限制此金鑰僅可使用 Generative Language API。不要把密鑰交給瀏覽器、聊天室、日誌或版本庫。
3. 在 Render 的 Environment 確認已有 `GEMINI_API_KEY`，不必重新輸入。其餘為選填。若 Events 尚未部署此版，選 Manual Deploy → Deploy latest commit。Live 後在服務的 HTTPS 網址加上 `/api/health`，確認 version 為 1.7.0、mode 為 tour。開啟 `/api/tour/status`，gemini 為 true 只表示有設定，尚未驗證服務可用性。
4. 用無痕視窗開啟學生 → 智慧問答，輸入「為什麼不能把姓名作為主鍵？」並按提問。確認收到 Gemini 回答，點來源核對原始字幕。按課程摘要、分析本片，輸入「參照另一張表」後按定位片段。教師 → AI 教學短片 → 選秒數 → 生成教學腳本，可編輯下載。每個雲端操作各計一次。請人工核對內容與分鏡時長。
5. 確認本機搜尋、六部教學影片及角色體驗可用，`/api/admin/users` 應為 404。管理員體驗只操作分頁資料。不要將受保護的 protected.js 設為公開站入口。

## 展示站啟動檢查

沿用原有服務及網址。根目錄為儲存庫根目錄，Dockerfile Path 為 `./Dockerfile`，預設最後一個建置階段為 showcase。不需手動設定 PORT，不要選擇 protected 或設定資料庫遷移當作啟動命令。若 Docker Command 曾被覆寫，請在既有展示站確認為 `node online.js`。不要對原站套用 render.yaml。

日誌依序顯示「開始啟動 v1.7.0」、「已監聽」及「首頁與 /api/health 已就緒」。剛開埠時可短暫收到 503。就緒表示核心路由及首頁檔案可用。Gemini、Neon、LINE 不參與健康檢查。若沒有第一行，請檢查 Events 的提交及映像檔、Docker Command、執行階段錯誤。若已就緒仍逾時，請比對日誌記錄的埠號與 Render 指派值，核對 Health Check Path 和服務事件，勿分享環境變數。

YouTube 確認方式為教師 → 匯入 YouTube → 輸入具嵌入權限的網址，貼上本人或授權字幕 → 加入並觀看。點播放、測試逐字稿時間，勾選同意及範圍後，再按分析本片。官方播放器內的 CC 不能直接當作可取用的文字。手機若限制自動播放，需手動按播放。

## 模型與免費上限

- 預設 `GEMINI_MODEL` 為 `gemini-3.1-flash-lite`，使用 Gemini REST generateContent。若模型無法使用，對照 [免費模型與定價](https://ai.google.dev/gemini-api/docs/pricing) 和 [專案限制](https://aistudio.google.com/rate-limit)，只選該專案可用的免費文字模型。程式不會自動升級或替你變更帳單。應用程式無法判定金鑰的計費層級。
- `GEMINI_RPM` 每個 IP 或已連結的 LINE 使用者每分鐘最多 4 次，全程序每分鐘上限 8 次。`GEMINI_DAILY_LIMIT` 全站每天最多 20 次，網頁及 LINE 共用，可調低，設 0 停用請求。每日臺灣時間上午八點換日。上游仍有自己的配額，可能提早限制。先扣額度、逾時不重試。遇 429 請稍後再試或使用本機搜尋。
- 單一程序預設只在暫存目錄存放日期和次數。Render 免費服務重新部署、重建或休眠後可能重設。若需跨重建上限，請先完成下節。公開展示沒有個人保證額度，校園共用 IP 可能合併計算。
- 問題及字幕會交給 Google 處理。自訂影片名稱與字幕須主動勾選，最多 8 部共 100 段、6000 字。分析本片只送出選定影片的字幕給 Gemini。影片檔留在本機。不使用真實學生個資。時間戳依字幕起點，模型只能選擇字幕編號，引用的語意仍可能有誤。

### 選用 Neon 計量

只在獨立展示資料庫 `focusflow_showcase` 進行。請使用 [Neon](https://console.neon.tech/) 免費專案，勿使用正式資料。先由資料庫擁有者在 SQL Editor 建立專用低權限角色和表，請勿授予其他角色或資料表存取權。

```sql
CREATE ROLE ff_tour_meter LOGIN;
CREATE TABLE public.ff_tour_usage (
  day date PRIMARY KEY,
  used integer NOT NULL CHECK (used > 0)
);
GRANT USAGE ON SCHEMA public TO ff_tour_meter;
GRANT SELECT, INSERT, UPDATE ON public.ff_tour_usage TO ff_tour_meter;
```

在 Neon 的 Roles 為該角色設定隨機密碼，透過 Connect 選擇該資料庫及角色。將 HTTPS 控制台提供的 PostgreSQL TLS 連線字串只存入 Render 的 `TOUR_QUOTA_DATABASE_URL`。不可沿用擁有者或正式資料庫的連線。計量使用原子更新，連線或權限錯誤將暫停雲端問答，不會自動切回本機計數。未設定此變數時計量只用本機檔案。切換計數方式請於換日後執行，以免當日次數重新計算。

## 選用 LINE 官方帳號

以下「站址」請換成展示站實際 HTTPS 根網址，不含尾端斜線。請使用展示專用頻道，避免覆蓋既有機器人的 Webhook。

1. 進入 [LINE Developers Console](https://developers.line.biz/console/)，建立或選擇 Provider。新增 LINE Login 頻道，選 Web app。在 LINE Login 分頁設定 Callback URL 為「站址/tour/line/callback」。測試期間使用有頻道角色的帳號；對外提供前另確認隱私權說明與發布狀態。
2. 在 [LINE Official Account Manager](https://manager.line.biz/) 的展示官方帳號，選設定 → Messaging API → 啟用，選擇**同一個 Provider**，讓兩個頻道的使用者識別碼一致。回 Developers 的 Messaging API 頻道取得 Channel secret，於 Messaging API 分頁簽發 Channel access token。勿選付費方案。
3. 到 Render 展示站 Environment 新增下列變數，儲存並部署。兩種 Channel secret 不可混用。

|變數|來源|
|---|---|
|TOUR_URL|展示站 HTTPS 根網址|
|LINE_LOGIN_ID|LINE Login → Basic settings → Channel ID|
|LINE_LOGIN_SECRET|LINE Login → Basic settings → Channel secret|
|LINE_SECRET|Messaging API → Basic settings → Channel secret|
|LINE_TOKEN|Messaging API → Channel access token|

4. 展示站啟動後，到 Messaging API → Webhook settings，設「站址/tour/line/webhook」，按 Verify，通過後再開啟 Use webhook。如有重複回覆，檢查官方帳號自動回應。勿填入受保護系統的 /line/webhook。
5. 用手機加入展示官方帳號好友，從站內「學生 → LINE 助教 → 使用 LINE 登入」完成連結。私訊「提問 外鍵是什麼？」後點回答中的影片連結，若手機限制自動播放，請按播放。回站內按解除展示連結，再傳訊確認無法使用模型。模擬綁定按鈕只供練習。

登入只請求 openid，透過 PKCE、state、nonce 與 LINE token 驗證。登入會離開本頁並重設分頁練習。伺服器僅在記憶體暫存連結與事件去重狀態，最長一小時，程序重啟須重新連結。Webhook 使用原始內容驗簽，僅處理個人文字私訊。收到簽章有效的事件先確認接收，再背景回覆，程序中斷時不保證送達。已連結使用者的提問、摘要、測驗與心智圖會使用 Gemini，可選擇內建或已發布的課程，不會讀取私人匯入教材。正式站上線前仍須實測外部供應商回呼、免費額度及手機跳轉。

## v1.6 既有功能回歸驗收

沿用原來的環境變數，不新增資料表或啟用付費功能。選「學生 → 智慧問答 → 智慧測驗」，先提交一次，再按「心智圖」兩次，第二次應顯示分頁快取。確認錯題回看、時間筆記與 PDF。另測試教師以字幕製作短片。詳見 [v1.6 學習工具](../README.md#v16-學習工具)。

LINE 連結後私訊「選片 2」、「測驗」，再以快速回覆作答，檢查解析與回看網址。解除連結後確認不能再呼叫模型。預設提問仍涵蓋兩部內建影片，未選片時的其他學習任務以第一部為準。測驗不會寫入網頁的個人進度。

## 本機驗證

執行 npm ci、npm test。安裝 Chromium、Python Playwright 與 FFmpeg 後，先以不含外部憑證的環境執行 `PORT=4381 node online.js`，另一終端執行 `python3 scripts/tour-test.py` 、`python3 scripts/tour-ai-test.py` 與 `python3 scripts/tour-youtube-test.py`。後兩者攔截雲端請求，驗證操作與錯誤處理，不會呼叫正式服務。

另可執行 `python3 scripts/tour-study-test.py`，以隔離回覆測試測驗、筆記、推薦、快取，並驗證實際 PDF 與短片下載。
