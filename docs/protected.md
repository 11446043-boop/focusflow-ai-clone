> 此為 v1.1 歷版文件。v1.2 的受保護程序已移至 protected.js，請勿用於公開站。舊的入口驗證與 Blueprint 步驟已失效，請勿直接套用。

# FocusFlow AI v1.1.0 上線前操作手冊

公開程式碼位於 [showcase/public-1.1](https://github.com/11446043-boop/focusflow-ai-clone/tree/showcase/public-1.1)。只操作獨立的 focusflow-ai-showcase，禁止共用正式環境變數或正式資料庫。

## 已建立展示站，首次啟動失敗時

1. Neon → Connect → 選擇獨立的 focusflow_showcase 庫，首次部署建議關閉 Connection pooling。複製完整 URI，保留百分比編碼和 `?sslmode=require&channel_binding=require`，不要包含 psql 指令、引號或空格。
2. Render → focusflow-ai-showcase → Environment，設定 SHOWCASE_DATABASE_URL，移除展示站誤設的 DATABASE_URL（包括空值），設定 NODE_ENV=production、DEMO_LOGIN=false。SHOWCASE_GATE、JWT_SECRET 各 32 至 128 字元，首次初始化的 SHOWCASE_STUDENT、SHOWCASE_TEACHER、SHOWCASE_ADMIN 各 20 至 128 字元。五者必須相異，使用無空白可見 ASCII 字元，建議各自產生 48 位隨機英數字。既有合格值不用更換。初始化後變更這三個變數不會更改既有帳號密碼。
3. 確認分支 showcase/public-1.1、Docker Command 為 `node protected.js`。儲存環境設定後選 Manual Deploy → Deploy latest commit。若儲存時已選 Save, rebuild, and deploy，確認部署的是新提交即可。
4. Logs 應顯示連線、展示庫檢查、pgvector、遷移 001 至 011、首次帳號與教材、交易提交及「隔離展示站已啟動」。開啟新站 /api/health 應見 `{"ok":true}`，無痕首頁應要求入口密碼。瀏覽器入口使用者名稱為 focusflow。
5. 啟動失敗時只分享「[展示站] 啟動失敗」那行。若停在連線池或 FF_BINDING，改用同一個 Neon 專案的直接連線，保留 TLS 與通道綁定。若停在展示庫檢查，確認專案、資料庫及是否已有其他資料表，勿刪庫或手動建立標記。若停在 pgvector，請核對資料庫擁有者的擴充套件權限。遷移失敗時保留原庫並核對失敗版號，不要手動修改已套用的 SQL。

## 先決定成本

本次無法讀取 Render 價格頁，以下依過去公布的方案估算，未核實現價、額度或所在地稅費。建立前請核對 [Render 價格](https://render.com/pricing)、[免費服務限制](https://render.com/docs/free) 和 [Neon 價格](https://neon.com/pricing)。若沒有免費選項、要求支付或預估金額非零，先停下確認。

|選擇|估算及建議|
|---|---|
|Render Free Web 加 Neon Free|在免費配額內目標每月 US$0。本次設定採用此路徑。免費網頁服務可能閒置約 15 分鐘後休眠，冷啟動可能錯過 LINE 回覆期限。展示前開站並實測，結束後停用。|
|Render Free Web 加 Render Free PostgreSQL|歷來免費資料庫約 1 GB、30 天到期且無受管備份。須確認可指定資料庫名稱、外部 TLS、來源限制和 vector。若未達條件請用 Neon。|
|持續運作的付費方案|過往 Starter Web 約 US$7/月、入門 PostgreSQL 約 US$6/月起，合計約 US$13/月起，另有儲存、頻寬、模型與訊息費。只供估算，未購買。|

展示以少量合成 WebM 為主。應用程式目前把每 4 MiB 一段的影片保存在 PostgreSQL，512 MiB 檔案本身就可能耗盡免費 DB。另須預留索引、寫入日誌、備份與驗證暫存空間。Base64 傳輸增加約三分之一大小。建議測試片每部 5 至 20 MiB、單人依序製作，每次只製作一部短片。不可依賴 Render 暫存磁碟保存資料。大量使用前先做好容量配額、獨立物件儲存與異步製片規劃。

## 第一步　核對公開分支

展示站只追蹤 showcase/public-1.1。請勿改動原本追蹤 main 的服務。舊報告的提交編號與去識別化的公開副本不同。原始 Git Bundle 僅供離線保管。

## 第二步　新建獨立資料庫

1. 開啟 [Neon Console](https://console.neon.tech/) → New Project，確認 Free，建立專題展示專用的新專案，選 PostgreSQL 16 和接近 Render 的區域。請勿使用正式庫的分支或複製資料。
2. 在新專案的 Databases 或 Branches → Roles & Databases 新增空資料庫 **focusflow_showcase**。選擇具有建立 vector 擴充套件權限的專用擁有者。勿事先匯入任何資料表。
3. 在 Connect 複製完整連線字串到 SHOWCASE_DATABASE_URL。只接受 sslmode=require 或 verify-full、channel_binding=require 或 prefer，拒絕重複與其他參數。所有遠端連線均驗證 TLS 憑證及主機名稱。要求通道綁定時必須完成 SCRAM-SHA-256-PLUS。支援 Neon 直接與 -pooler 主機格式，建議先直接連線完成遷移。連線池採交易內設定與鎖定，不使用工作階段持久設定。
4. 展示程式拒絕同時設定 DATABASE_URL、不同庫名或已存在一般資料表且無展示標記的 public schema。首次啟動在同一筆交易建立 001 至 011、三角色及合成教材。後續重啟會核對標記與遷移。請勿手動偽造標記。若發生錯誤先查 Logs，不要重設其他資料庫。

## 第三步　取得受限 HTTPS 網址

**套用 Blueprint 會建立網際網路可達的服務。即使有密碼保護，仍須先取得對外展示授權。**

1. 開啟 [Render Dashboard](https://dashboard.render.com/) → New → Blueprint，選原本公開庫，分支選 showcase/public-1.1。Blueprint Path 填 **render-showcase.yaml**。不要選舊的 render.yaml。若看不到自訂路徑，改用下方手動方式。
2. 確認只會新增 **focusflow-ai-showcase** 一個 Free Web Service，Docker、啟動指令 node protected.js、健康檢查 /api/health、Auto Deploy Off。輸入 SHOWCASE_DATABASE_URL。確認成本、服務範圍及公開授權後才按 Apply。若名稱已被使用，請另選唯一測試名稱，不能覆寫既有服務。
3. 手動替代方式為 New → Web Service → 選原本公開庫、上述分支、Docker、Free、Advanced → Docker Command 填 node protected.js。依下表加入變數，設定健康檢查及關閉自動部署。不要連接正式站的 Environment Group。不要用預設 node server.js 啟動展示站。
4. 等待 Live，複製服務頁實際分配的 HTTPS 網址。先開無痕視窗，確認會要求入口帳密。若未詢問就能直接瀏覽首頁，立即暫停該測試服務。只允許健康檢查 GET /api/health 和需要有效 LINE 簽章的 POST /line/webhook 略過入口密碼。
5. 在服務 Environment 檢視自動產生的祕密並存入自己的密碼管理器。若介面無法檢視產生值，請在首次建立前改用手動方式自行產生。每項使用不同的 48 字元隨機英數值。

|設定或帳號|用途|
|---|---|
|NODE_ENV、DEMO_LOGIN|分別為 production 和 false，禁止免密碼登入。|
|JWT_SECRET|專用隨機祕密，至少 32 字元。|
|SHOWCASE_GATE|瀏覽器第一層使用者名稱為 focusflow，密碼使用此值。只給獲准人員。|
|SHOWCASE_STUDENT|網站一般登入 s01 的初始密碼。|
|SHOWCASE_TEACHER|網站一般登入 t01 的初始密碼。|
|SHOWCASE_ADMIN|管理員專屬入口 a01 的初始密碼。禁止分享給訪客。|

對外發給老師時，僅以校方核准的私密管道分送入口密碼及個別測試帳號，勿公開管理員或服務憑證。若學校要求在公開頁面展示，請由團隊現場登入投影，勿公開張貼密碼。首次登入各角色後到個人中心更改密碼並妥善保存。帳號密碼以 scrypt 雜湊儲存，重啟不會重設。更改環境中的初始化密碼不會重設現有帳號。展示站停用自行註冊、忘記及重設密碼。管理員務必保管新密碼。登出網站後關閉全部無痕視窗以清除瀏覽器入口認證，展示結束後輪替入口密碼或暫停服務。請勿在此站存放真實學生資料。

## 第四步　串接外部服務

先完成網站三角色驗收，這一步可稍後處理。請在新站 Environment 設定 APP_URL 為實際 HTTPS 來源，不含路徑、參數或末尾斜線。變更後僅重新啟動新測試站。

- **Gemini**　開啟 [Google AI Studio](https://aistudio.google.com/apikey) → Create API key → 選獨立測試專案。在 [模型清單](https://ai.google.dev/gemini-api/docs/models) 及 [費率](https://ai.google.dev/gemini-api/docs/pricing) 核對可用模型、免費額度與資料條款。只將金鑰存入 GEMINI_API_KEY。GEN_MODEL 選支援 generateContent 的型號，EMBED_MODEL 需支援 batchEmbedContents 及 768 維。現有預設值可能已改版。管理員 → 服務設定 → 測試連線。此操作可能計入用量。再由教師重新匯入合成字幕建立向量，學生測試語意問答、時間戳及跨課拒絕。單純開啟服務不會自動把舊字幕向量化。
- **LINE**　到 [LINE 官方帳號管理](https://manager.line.biz/) 選獨立測試帳號 → 設定 → Messaging API → 啟用，再到 [LINE Developers](https://developers.line.biz/console/) → Provider → Messaging API Channel。Basic settings 的 Channel secret 放入 LINE_SECRET，Messaging API 的 Channel access token 放入 LINE_TOKEN。後台先測試機器人資訊。Webhook URL 填實際 HTTPS 網址加 /line/webhook，按 Verify，成功後開 Use webhook，依需求開重送並關閉重複自動回覆。學生 → 個人中心 → 取得一次性綁定文字，五分鐘內私訊機器人。依序傳送「課程」、「選課 IM301」、「什麼是主鍵」，核對引用、登入後影片跳轉及解除綁定。手機內建瀏覽器可能再次要求入口密碼。請勿把入口密碼放進網址。免費站休眠與同步模型延遲可能影響回覆，正式使用前須實測。
- **YouTube**　用有權展示、開放嵌入且含字幕的影片。教師 → 課程教材 → 貼網址並選繁體中文字幕，檢查首段、中段與末段時間。學生搜尋及點擊時間戳，驗證另一門課無法取得字幕。平台目前使用第三方字幕讀取套件，供應商可能限制雲端 IP。失敗時使用合法 SRT 或 VTT 匯入，不能保證任何公開影片都能抓取。
- **手機**　使用 HTTPS，iPhone Safari → 分享 → 加入主畫面，Android Chrome → 選單 → 安裝應用程式或加入主畫面。測試桌面圖示啟動、入口密碼、角色登入、播放與續播、旋轉、LINE 深層連結、飛航模式提示、恢復連線及登出。確認離線無法讀取個資或影片。入口 Basic 認證可能影響獨立視窗及 PWA 安裝，需在兩種真機記錄結果，勿為了安裝而移除保護。

## 驗收紀錄與限制

- 本機 39 項回歸測試全數通過。Docker 建置完成。新增 scripts/check-online.sh 使用無外網容器、臨時專屬 PostgreSQL 16.16 與 pgvector 1.0.0，實際驗證 11 版遷移、餘弦距離、三角色登入、Secure/HttpOnly Cookie、課程教材、管理權限、入口保護、停用註冊、無效 Webhook 拒絕、短片輸出和重啟保留三人四課。第一次重啟驗收遇到容器名稱尚未釋放，改用獨立名稱後整套重跑通過。
- Docker 測試要求 Web 容器 512 MiB、0.5 CPU，搭配 Node 24.24.0、FFmpeg 5.1.9，單次短片輸出 55,170 位元組。Node 主程序 VmHWM 約 201 MiB，不含 FFmpeg 子程序及資料庫。無法由此推論 Render 免費機型效能，尚未做滿載壓測。
- 敏感資訊檢查涵蓋歷史文字檔與敏感路徑。命中項目複核為公開帳號名稱、測試設定、執行時隨機產生的密碼變數與本機連線樣板。未發現明文正式金鑰。自動掃描無法保證所有檔案都不含敏感內容，原始 Git 作者資訊仍須私人保管。
- 尚未驗證 Render Blueprint 實際套用、外部 PostgreSQL TLS、付費與配額、實際 HTTPS、Google、LINE、YouTube 及手機真機。Render 控制台現有設定未讀取，也未變更。正式資料庫和既有網站均未操作。
- 停止展示時，先停用測試 LINE Webhook、暫停新站並撤銷外部金鑰。依保留需求先完整備份測試庫，再於另一空庫演練還原。不要把資料庫備份或憑證放進 Git。
