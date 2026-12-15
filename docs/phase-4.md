# FocusFlow AI 智慧學習平台 0.4.0｜課程與修課管理

本次從第三階段 617b7ed 建立 feature/phase-4-courses。所有測試採合成資料。未推送、合併、部署，也沒有操作正式資料庫。

## 功能與權限

| 操作 | 已修學生 | 未修或待審學生 | 授課教師 | 其他教師 | 管理員 |
| --- | --- | --- | --- | --- | --- |
| 查看已發布課程及公告 | 可 | 不可 | 可 | 不可 | 可 |
| 讀取影片、逐字稿及 AI 問答 | 可 | 不可 | 可 | 不可 | 可 |
| 檢視草稿與封存內容 | 不可 | 不可 | 可 | 不可 | 可 |
| 編輯、發布、封存及恢復 | 不可 | 不可 | 可 | 不可 | 可 |
| 章節、公告、名單、邀請、審核、匯出、操作紀錄 | 不可 | 不可 | 可 | 不可 | 可 |
| 變更負責教師、指派未分配舊教材 | 不可 | 不可 | 不可 | 不可 | 可 |

每門課設一位授課教師。管理員可在編輯課程時更換為其他已核准教師。教師建立課程時由後端指定自己。封存時保留選課、教材、章節與公告，學生無法再存取。恢復後沿用先前的發布狀態。未過期的邀請碼在恢復發布後可再次使用。

學生可依名稱、代碼、授課教師、學期及分類篩選。管理者另可篩選發布狀態。課程編輯支援學年度、學期、課名、代碼、介紹、分類、授課時間及地點，並可選四款內建封面。課程首頁統計取自目前登入者能管理的課程，修課人次與教材關聯按課程加總，同一學生修兩門會計兩人次。

## 操作驗收

1. 依 [操作手冊](../README.md) 啟動隔離站。使用 t01 建課並選擇已發布狀態，在課程概覽建立公告與章節。授課教師可修改、排序或隱藏章節，隱藏時保留影片並改列未分類。
2. 在修課學生頁搜尋姓名與學號，或新增已存在且有效的學生。IM301 內有 s05 的待審申請。可核准、退回、移除修課資格。移除不影響學生帳號。
3. 邀請碼為 80 位元隨機值，僅顯示一次，資料庫保存摘要。有效期 1 至 8760 小時，額度 1 至 10000 次。產生新碼會停用舊碼。使用者每十分鐘限嘗試 12 次。直接加入及送審均占用額度，重複送件不另扣次數。曾移除或退回的學生再次加入必須送審。
4. 使用 [CSV 範本](../public/students.csv)，保留第一列「學號」，其後每行一個編號。可填 s06 與 s07。採 UTF-8 單欄，最多 200 筆、64 KB。先預覽姓名及逐列錯誤，修正後重新選檔。有錯誤會整批取消。匯出只含有效修課紀錄的學號與姓名，與匯入格式不同。
5. 在教材與 AI 助教頁加入 YouTube 連結、章節及時間戳字幕。可選整門課程或目前影片，點選引用會切換來源影片並定位。無 Gemini 金鑰時只顯示關鍵字搜尋及引用，不產生 AI 答案。
6. 使用管理員入口 a01 開啟全站課程，查看統計、未分配教材、負責教師及各課程最近 100 筆操作。新增教學影片的 ID 必須唯一。透過 JSON 匯入的舊影片沒有預設課程，須先由管理員指派。

## 主要 API

| 路徑 | 用途 |
| --- | --- |
| GET、POST /api/courses | 可存取課程清單及建立課程 |
| POST /api/courses/join | 使用邀請碼加入或申請 |
| GET /api/courses/legacy | 管理員查詢未分配影片 |
| GET /api/courses/:id | 詳情、教材、章節、公告及有權限時的名單和紀錄 |
| POST /api/courses/:id/edit、archive、restore | 編輯及封存狀態 |
| POST /api/courses/:id/chapter、announce、assign | 章節、公告及指派教材 |
| POST /api/courses/:id/invite、disable | 產生、更新及停用邀請碼 |
| POST /api/courses/:id/add、remove、approve、reject | 修課名單及審核 |
| POST /api/courses/:id/preview、import | CSV 預覽與匯入 |
| GET /api/courses/:id/export | 下載名單 |
| GET /api/courses/:id/search、POST /api/courses/:id/ask | 課程範圍的檢索及問答 |

正式模式的影片 API 以 course 查詢參數指定課程，會驗證角色、授課或修課關聯、課程狀態與影片歸屬。未提供課程時僅管理員可存取全站影片。學生無法取得名單、邀請碼或操作紀錄。平台只控制站內教材與 API，無法撤回已讀內容或限制 YouTube 上公開影片的站外播放。

## 資料庫關聯

```mermaid
erDiagram
    ff_users ||--o{ ff_course_teachers : 授課
    ff_courses ||--|| ff_course_teachers : 負責教師
    ff_users ||--o{ ff_enrollments : 修課
    ff_courses ||--o{ ff_enrollments : 選課狀態
    ff_courses ||--o{ ff_chapters : 分章
    ff_courses ||--o{ ff_course_videos : 教材
    ff_chapters o|--o{ ff_course_videos : 歸類
    ff_videos ||--o{ ff_course_videos : 指派
    ff_videos ||--o{ ff_segments : 字幕與向量
    ff_courses ||--o| ff_course_invites : 邀請
    ff_courses ||--o{ ff_announcements : 公告
    ff_courses ||--o{ ff_course_log : 操作紀錄
    ff_users ||--o{ ff_course_log : 操作者
```

003 新增八張表，保留 001、002。課程代碼唯一，修課及教材以課程和對象為複合主鍵。章節與影片採複合外鍵防止錯置。加入課程在同一交易內鎖定課程、核對邀請碼、扣額度、寫入修課及稽核紀錄。完整備份與復原請參閱 [README](../README.md)。教材 JSON 不包含課程或帳號。

## 測試證據與限制

Node.js 24 共 25 組通過，含原有 13 組以及新增 12 組。新測試涵蓋既有資料庫升級、教師隔離、邀請碼、舊教材、逐字稿、AI 授權、封存與草稿、移除與重新申請、CSV、審核、管理員更換教師與完整快照復原。隔離庫快照在新 PGlite 執行個體還原，逐列核對 15 張表。外部 PostgreSQL、正式 pg_dump 還原、Render 與真實 Gemini、YouTube 服務尚未驗收。

Chromium 驗證三種寬度的登入、課程篩選、角色首頁、章節與名單，並另行實測建課、編輯、公告、CSV 預覽與匯出、邀請碼加入及跨影片跳轉。截圖使用隔離站合成資料，不代表實際學生或學習成效。

| 畫面 | 桌面 1440 | 平板 820 | 手機 390 |
| --- | --- | --- | --- |
| 學生課程首頁 | [查看截圖](phase4/student-1440.png) | [查看截圖](phase4/student-820.png) | [查看截圖](phase4/student-390.png) |
| 課程詳情 | [查看截圖](phase4/overview-1440.png) | [查看截圖](phase4/overview-820.png) | [查看截圖](phase4/overview-390.png) |
| 教師課程管理 | [查看截圖](phase4/teacher-1440.png) | [查看截圖](phase4/teacher-820.png) | [查看截圖](phase4/teacher-390.png) |
| 修課學生管理 | [查看截圖](phase4/roster-1440.png) | [查看截圖](phase4/roster-820.png) | [查看截圖](phase4/roster-390.png) |
| 管理員全站課程 | [查看截圖](phase4/admin-1440.png) | [查看截圖](phase4/admin-820.png) | [查看截圖](phase4/admin-390.png) |

## 第五階段建議

先改善手機名單及表單的操作、鍵盤焦點與色彩對比，再加入學期篩選記憶、章節跳轉及搜尋載入提示。學習進度仍標記開發中，待有真實觀看事件與隱私規則後再顯示數據。
