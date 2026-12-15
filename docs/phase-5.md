# FocusFlow AI 智慧學習平台 · 第五階段成果

版本 0.5.0。從 `feature/phase-4-courses` 的 `a5ffda2` 建立 `feature/phase-5-ui-ux`。其前兩版為 `617b7ed` 與 `91e95d3`。以 `git log --oneline --decorate -5` 查閱版本。未推送、合併 main、操作正式資料庫或部署 Render。

## 使用者可以做什麼

| 範圍 | 交付內容 | 驗證邊界 |
| --- | --- | --- |
| 公開網站 | 品牌導覽、產品插圖、三項核心功能、引用流程、教學情境、帳號入口與頁尾 | 無外部字體請求或行銷數字 |
| 學生 | 個人歡迎區、加入課程、分類學期搜尋、課程狀態、最近五則授權公告、影片與助教入口 | 進度與觀看紀錄仍標示開發中 |
| 教師 | 課程數、已發布課程、修課人次、教材影片關聯數、建立課程、教材、名單、公告與 AI 工具 | 從授課範圍的實際資料計算，人次跨課程累加 |
| 管理員 | 全站課程數、帳號總數、啟用教師與待審教師數、帳號篩選、審核、停用、操作確認、稽核入口 | 指標讀取管理員授權的清單，未建立歷史趨勢報表 |
| 學習頁 | 章節切換、播放器、字幕反白、兩種檢索範圍、提問建議、等待提示、來源跳轉、手機分頁 | 對話僅保留在當次學習頁。未設定 Gemini 時只顯示教材片段 |
| 共用互動 | 主題及側欄偏好、行動選單、表單提示、顯示密碼、送出鎖定、空白狀態、載入骨架、通知及 404 | 已設鍵盤焦點、跳至內容、Esc 關閉、減少動態效果。未完成完整無障礙稽核 |

## 隔離站與資料保護

使用 Node.js 24、Bash，在專案根目錄執行以下指令。請輸入獨立的 12 至 128 字元測試密碼。

```bash
npm ci
read -rsp '請輸入本次測試密碼 ' LAB_PASSWORD
LAB_PASSWORD="$LAB_PASSWORD" npm run lab
unset LAB_PASSWORD
```

開啟終端機顯示的本機網址。一般登入可用 s01、t01，管理員入口用 a01。所有帳號皆為合成資料。測試站使用獨立的記憶體 PGlite 與 pgvector，關閉後不保留變更。選「資料庫管理」進入「教材與 AI 助教」，搜尋「主鍵」，再以整門課程範圍提問「外鍵」，點引用切到第二段短片。兩部各 24 秒的無聲教學短片只在隔離站註冊。正式站沒有測試影片對應表。

自訂封面由課程建立與編輯 API 處理。僅授課教師及管理員可更換，讀取 `GET /api/courses/:id/cover` 時再次檢查課程權限。限制單張 JPEG、PNG、WebP、1 MiB、1600 萬畫素，檢查編碼、實際格式與解碼結果。Sharp 校正方向、置中裁切為 960 × 420 並重新編碼 WebP，去除原始中繼資料。圖片預覽展示裁切比例，實際以伺服器結果為準。

新遷移 `004.sql` 建立 `ff_course_covers`，course 為主鍵兼指向 ff_courses 的外鍵，image 為 bytea。交易一併保存圖片、課程及稽核。更換時覆寫同課程圖片，切回預設時停止提供自訂圖，保留庫內舊圖。沒有 Render 磁碟依賴。需先備份，在獨立 PostgreSQL 驗證 `npm run db -- migrate`，健康檢查會確認新表存在。依 README 完整備份與還原並核對封面，教材 JSON 匯出與 Git Bundle 均不含正式資料庫。正式環境需另評估資料庫容量、圖片尖峰轉碼與讀取成本。

## 視覺規範

| 項目 | 使用方式 |
| --- | --- |
| 識別 | 原創 F 形標誌、青藍色筆畫、書本與播放光軌插圖。介面圖示使用既有 Lucide 系列 |
| 色彩 | 深藍 #0A1534 作品牌底色，靛紫 #5045DC 作主要動作，青藍 #6BF1FF 作亮點。淺色底 #F5F7FC，白色卡片。深色底 #0D152A，卡片 #192440 |
| 排版 | Inter 搭配 Noto Sans TC、微軟正黑體及系統字型，基準 15px、行高 1.6，標題隨視窗縮放 |
| 元件 | 11px 按鈕圓角、17 至 22px 卡片圓角、淡邊框。狀態搭配文字，逐字稿命中詞以黃色標示 |
| 響應式 | 1050px 以下提供行動選單與學習分頁，760px 以下改用單欄及帳號卡片，支援 prefers-reduced-motion |

## 驗收

Node.js 24 以 `npm test` 跑原有 25 組與新增 1 組。新增測試涵蓋圖片格式偽裝與容量拒絕、非授課教師禁止寫入、未修學生禁止讀取、授權解碼尺寸、回復預設與公告隔離。完整隔離庫快照也納入封面表。`npm audit` 本次未回報已知弱點。

最終結果為自動化測試 26 組全數通過，未跳過任何測試。下列六種視窗均通過上列功能的瀏覽器操作與下表檢查。

| 尺寸 | 介面 | 結果 |
| --- | --- | --- |
| 1920 × 960、1440 × 960、1280 × 960 | 桌面三欄與側欄 | 通過 |
| 820 × 960 | 平板選單與分頁 | 通過 |
| 390 × 844、360 × 844 | 手機選單與分頁 | 通過 |

使用 Python Playwright 及 Chromium 156，專案根目錄執行 `python scripts/browser.py`。可用 CHROMIUM 指定本機瀏覽器執行檔。腳本逐尺寸建立隔離站，失敗會回報頁面、JavaScript 錯誤或越界控制項，會重新產生 1440、390 截圖。測試使用桌面 Chromium 調整視窗，未模擬觸控硬體或 Safari。

| 驗收範圍 | 操作 |
| --- | --- |
| 公開首頁、註冊、登入 | 查看頁面、切換密碼顯示、各角色登入與登出 |
| 學生、課程、個人中心 | 搜尋 IM301、開啟概覽、檢查帳號選單與深色偏好重新整理 |
| 影片與助教 | 搜尋反白、點擊來源、確認跨影片播放秒數、無生成回答標示 |
| 教師與名單 | 編輯上傳合成圖片、檢查預覽、讀取轉碼封面、顯示修課名單 |
| 管理員 | 查看真實隔離庫統計、搜尋使用者、開啟停用確認後取消 |
| 導覽 | 小尺寸切換章節與助教、開關選單，大尺寸收合側欄 |

補充回歸使用隔離的 YouTube 標題與播放器模擬，驗證新增課程、編輯、章節、公告、CSV 匯入匯出、邀請碼加入、手動字幕、跨片搜尋和問答跳轉。Gemini 使用自動化模擬。未驗證外部 YouTube 服務、正式 Gemini、正式 Render、外部 PostgreSQL 或 SMTP。版面檢查涵蓋文件寬度、控制項邊界及代表性截圖，無法保證任意字型、極長內容或所有瀏覽器組合。

## 截圖索引

| 畫面 | 桌面 | 手機 |
| --- | --- | --- |
| 首頁 | [1440](phase5/landing-1440.png) | [390](phase5/landing-390.png) |
| 登入 | [1440](phase5/login-1440.png) | [390](phase5/login-390.png) |
| 註冊 | [1440](phase5/register-1440.png) | [390](phase5/register-390.png) |
| 學習首頁 | [1440](phase5/student-1440.png) | [390](phase5/student-390.png) |
| 課程概覽 | [1440](phase5/detail-1440.png) | [390](phase5/detail-390.png) |
| 助教 | [1440](phase5/studio-1440.png) | [390](phase5/studio-390.png) |
| 深色播放 | [1440](phase5/dark-1440.png) | [390](phase5/dark-390.png) |
| 個人中心 | [1440](phase5/profile-1440.png) | [390](phase5/profile-390.png) |
| 教師 | [1440](phase5/teacher-1440.png) | [390](phase5/teacher-390.png) |
| 名單 | [1440](phase5/roster-1440.png) | [390](phase5/roster-390.png) |
| 後台 | [1440](phase5/admin-1440.png) | [390](phase5/admin-390.png) |
| 帳號 | [1440](phase5/users-1440.png) | [390](phase5/users-390.png) |
| 手機導覽 | 自動收合 | [選單](phase5/menu-390.png) · [章節](phase5/chapters-390.png) |

## 異動檔案

- 介面與品牌位於 public 下的 index.html、404.html、app.js、courses.js、experience.js、studio.js、theme.js、design.css、studio.css、mark.svg、atlas.svg、icons.svg。
- 後端與版本包含 server.js、storage.js、courses.js、covers.js、migrations/004.sql、package.json、package-lock.json。
- 驗證包含 test/courses.test.js、scripts/lab.js、scripts/lessons.js、scripts/media/0.webm、scripts/media/1.webm、scripts/browser.py。
- 文件包含 README.md、本報告及 docs/phase5 下的實際截圖。

## 備份與推送邊界

origin 讀寫位址為 https://github.com/11446043-boop/focusflow-ai-clone.git 。查詢遠端分支只看到 main 指向 1b52893。Render 設定檔未宣告追蹤分支或自動部署開關，無法據此判斷正式服務與預覽環境的觸發條件。未執行推送。

將工作區上層的 focusflow-phases-3-4.bundle 與 focusflow-phases-3-5.bundle 另存到受控位置。可在原專案執行 `git bundle verify ../focusflow-phases-3-5.bundle`。還原至新目錄可執行 `git clone -b feature/phase-5-ui-ux ../focusflow-phases-3-5.bundle ../focusflow-restored`。保留 Git 作者資訊，分享前需考量作者隱私。已檢查常見金鑰、帳密、連線字串與個資模式，掃描只能降低遺漏風險。

待查明 Render 服務的 Branch、Auto-Deploy、預覽與 Blueprint 連動並取得使用者明確確認後，才依序重新檢查遠端、試推、推送與核對。若出現同名分支或非預期部署連動就停止。以下均為待確認操作。

```bash
git remote get-url --push origin
git ls-remote --heads origin
git push --dry-run origin feature/phase-3-auth feature/phase-4-courses
git push --atomic origin feature/phase-3-auth feature/phase-4-courses
git ls-remote --heads origin feature/phase-3-auth feature/phase-4-courses
```

第五階段分支留在本機及 Bundle。未包含任何 main 更新或強制推送。

## 第六階段建議

1. 優先建立授權影片上傳、斷點續傳與物件儲存，整合短效播放網址、檔案檢查、轉碼狀態及失敗重試。
2. 支援 SRT、VTT 匯入、時間軸編輯、段落重疊提示、逐字稿版本與回復，保留原影片及引用對應。
3. 將索引重建移至背景工作，記錄字幕版本與片段來源，驗證權限撤銷後的快取與跨影片引用。
4. 完成真機觸控、鍵盤與讀屏驗收，再依校方同意範圍設計可刪除的學習進度資料。
