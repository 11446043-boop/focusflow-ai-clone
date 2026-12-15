# FocusFlow AI 智慧學習平台

**資訊管理系專題 · v1.1.0**　[本機操作](#在自己的電腦試用) · [展示部署](docs/online.md) · [功能驗收與更多截圖](docs/v11.md)

學生複習一小時的課程影片時，常常只想找回老師解釋某個觀念的那幾秒。FocusFlow AI 將課程、逐字稿搜尋、時間戳與問答放在同一頁。學生可以回到原始影片核對答案，教師也能從自願分享的提問安排複習。

![課程章節、影片、字幕搜尋及助教](docs/v11/studio-1440.png)

## 三分鐘展示

1. 以學生身分開啟 **IM301 資料庫管理**，搜尋「主鍵」，點時間戳並切換至外鍵教材。播放幾秒後，到「進度與紀錄」續播。
2. 以教師身分打開同一門課，查看提問分群，輸入兩句旁白，製作有字幕和配音的直式短片。
3. 管理員可以審核教師、管理帳號及課程、查看操作紀錄與服務設定。展示時由負責人操作管理員介面。

| 學生學習紀錄 | 教師分析與腳本 |
|---|---|
| ![續播與觀看進度](docs/v11/history-1440.png) | ![教學分析](docs/v11/insights-1440.png) |

![教師短片製作工具](docs/v11/reel-1440.png)

畫面來自 v1.1.0 隔離站，課程、帳號及提問皆為合成資料。公開原始碼不含展示站登入密碼。教師評閱網址及個別帳號由負責人另行提供。

## 主要功能

| 情境 | 功能 |
|---|---|
| 課程管理 | 章節、公告、封面、邀請碼、名單匯入、修課申請與課程封存 |
| 影片學習 | YouTube、MP4、WebM、分段儲存、SRT / VTT、關鍵字反白及跨影片時間戳 |
| 智慧助教 | 課程權限過濾、pgvector 向量檢索、Gemini 引用回答與 LINE 個別綁定 |
| 教學改善 | 分享提問分群、報表匯出、短片腳本、語音合成、審核及發布 |
| 行動操作 | 響應式畫面、深淺主題、PWA 離線提示及個人觀看紀錄 |

## 系統架構

```mermaid
flowchart TD
  A["瀏覽器及手機 PWA"] --> B["HTTPS 展示入口與角色登入"]
  B --> C["Node.js / Express 課程授權"]
  L["LINE Messaging API"] --> S["簽章驗證與學生綁定"]
  S --> C
  C --> D["PostgreSQL 與 pgvector"]
  C --> E["課內逐字稿檢索與來源引用"]
  E --> D
  E -.-> G["Gemini API"]
  C --> F["FFmpeg、ffprobe、Sharp 與語音合成"]
  A -.-> Y["YouTube 播放器"]
```

瀏覽器只能經過後端讀取獲授權的教材。上傳影片以 4 MiB 分段存入 PostgreSQL。一般教學影片的程式上限為 512 MiB，免費測試站建議使用小型合成影片。觀看秒數由播放器估算，僅供學習回顧。

## 在自己的電腦試用

安裝 [Node.js 24 LTS](https://nodejs.org/) 及 [FFmpeg](https://ffmpeg.org/download.html)，確認 ffmpeg 和 ffprobe 都在 PATH。原始碼下載者可直接在解壓縮後的專案資料夾執行最後兩行。Windows 也可雙擊 Start-FocusFlow.cmd。

```sh
git clone --single-branch --branch showcase/public-1.1 https://github.com/11446043-boop/focusflow-ai-clone.git
cd focusflow-ai-clone
npm ci --include=dev
node scripts/lab.js --local
```

開啟終端機顯示的 127.0.0.1 網址。一般入口使用學生 s01 或教師 t01，管理員入口使用 a01。本機臨時密碼每次啟動隨機產生。停止服務後資料會清空。請勿把這個共用密碼模式連接到公開網路。

本機展示採用內嵌 PostgreSQL 和 pgvector，不需要外部憑證，可操作搜尋、續播及本機製片。Gemini、LINE、YouTube 供應商字幕與正式 HTTPS 需另外驗證。無金鑰時不會提供虛構的模型回答。

## 驗證與部署

- 執行 `npm test` 驗證帳號、權限、課程、向量、影片與 API。測試中的外部模型與 LINE 回覆使用隔離模擬。
- Linux 安裝 Docker、Bash 和 OpenSSL 後，可執行 `docker build -t ff-preview:1.1 .` 和 `bash scripts/check-online.sh`。初次下載映像及套件需要網路，驗收容器不連外。
- 受限展示站請依[集中設定手冊](docs/online.md)使用 **render-showcase.yaml** 及 **node online.js**。舊版 render.yaml 不適用本次展示。
- 展示分支保留各階段的程式變更，作者資料經去識別化，因此提交識別碼與早期報告不同。舊版操作說明僅供沿革參考。未經授權請勿提交個人資料、帳密、課程內容或資料庫備份。
