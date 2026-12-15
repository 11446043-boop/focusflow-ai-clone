# FocusFlow AI 智慧學習平台 0.3.0｜第三階段驗收紀錄

以第二階段 91e95d3 為基礎。未操作正式資料或部署網站。安裝、管理員初始化、隔離帳號與郵件設定詳見 [操作手冊](../README.md)。

## 角色與限制

| 操作 | 學生與待審教師 | 核准教師 | 管理員 |
| --- | --- | --- | --- |
| 影片清單、逐字稿、搜尋、問答、時間戳 | 可用 | 可用 | 可用 |
| 新增影片與手動字幕 | 無權限 | 可用 | 可用 |
| 修改自己的名稱與密碼 | 可用 | 可用 | 可用 |
| 使用者清單、審核、變更學生與教師角色、操作紀錄 | 無權限 | 無權限 | 可用 |
| 在網站建立管理員 | 不可 | 不可 | 不可 |

待審與退回者以學生角色登入。課程、修課名單與學習紀錄標示開發中。現有 AI 教學工具提供影片搜尋與問答，不含教學短影音生成。

## 驗收結果

- Node.js 測試共 13 組，原有 7 組與新帳號測試 6 組全部通過。使用隔離 PostgreSQL 相容引擎、pgvector、合成資料及模擬郵件傳送。
- Chromium 的 1440、820、390 像素寬度都完成三種身分登入、首頁、導覽與登出。820 像素另驗證教師申請、核准、重新登入及修改顯示名稱。
- 原有 JSON 示範模式在 390 與 1280 像素驗證搜尋、問答與引用跳轉。模擬播放器收到第 45 秒播放指令。
- 正式 PostgreSQL、真實 SMTP 投遞、Gemini、YouTube 播放與 Render 尚未連線驗收。未對外開放，無真實學生資料。帳號備份應使用資料庫完整備份。
- 第四階段先建立課程、授課教師與選課關聯，再限制教材讀取和 AI 檢索範圍。上線前仍需核驗信箱及校方身分、演練完整備份復原。

## 畫面紀錄

以下截圖使用隔離帳號，顯示實際的空影片清單及待審申請。

| 畫面 | 桌面版 | 手機版 |
| --- | --- | --- |
| 登入 | [登入](screenshots/login.png) | [登入](screenshots/login-mobile.png) |
| 註冊 | [註冊](screenshots/register.png) | [註冊](screenshots/register-mobile.png) |
| 學生 | [學習首頁](screenshots/student.png) | [學習首頁](screenshots/student-mobile.png) |
| 教師 | [教學儀表板](screenshots/teacher.png) | [教學儀表板](screenshots/teacher-mobile.png) |
| 管理員 | [系統管理](screenshots/admin.png) | [系統管理](screenshots/admin-mobile.png) |
| 使用者管理 | [使用者清單](screenshots/users.png) | [使用者清單](screenshots/users-mobile.png) |
