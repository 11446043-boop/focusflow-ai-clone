# FocusFlow AI v1.1.0 上線前操作手冊

**目前沒有對外網址。** 本次從 d5b9cf0 建立 deploy/showcase-1.1。沒有推送、公開網站、啟用付費資源或操作正式資料庫。下列操作由專案持有人在授權後執行。請使用密碼管理器與服務的祕密欄位，不要把金鑰、資料庫網址、密碼或設定截圖傳給他人。

## 只想自己先看

目前 Codex 環境只有 SSH。如果環境管理介面可用，開啟 Settings → Codex Cloud → Environments → 選擇本環境 → Edit Environment → HTTP Previews → 新增 3000 → Apply to this chat。完成後告知已套用即可，不需要傳任何密碼。必須另行啟動對應連接埠的受限服務，才會有本次工作環境可用的預覽。長期展示或 LINE Webhook 建議採用以下獨立站。

## 先決定成本

本次無法讀取 Render 價格頁，以下依過去公布的方案估算，未核實現價、額度或所在地稅費。建立前請核對 [Render 價格](https://render.com/pricing)、[免費服務限制](https://render.com/docs/free) 和 [Neon 價格](https://neon.com/pricing)。若沒有免費選項、要求支付或預估金額非零，先停下確認。

|選擇|估算及建議|
|---|---|
|Render Free Web 加 Neon Free|在免費配額內目標每月 US$0。本次設定採用此路徑。免費網頁服務可能閒置約 15 分鐘後休眠，冷啟動可能錯過 LINE 回覆期限。展示前開站並實測，結束後停用。|
|Render Free Web 加 Render Free PostgreSQL|歷來免費資料庫約 1 GB、30 天到期且無受管備份。須確認可指定資料庫名稱、外部 TLS、來源限制和 vector。若未達條件請用 Neon。|
|持續運作的付費方案|過往 Starter Web 約 US$7/月、入門 PostgreSQL 約 US$6/月起，合計約 US$13/月起，另有儲存、頻寬、模型與訊息費。只供估算，未購買。|

展示以少量合成 WebM 為主。應用程式目前把每 4 MiB 一段的影片保存在 PostgreSQL，512 MiB 檔案本身就可能耗盡免費 DB。另須預留索引、寫入日誌、備份與驗證暫存空間。Base64 傳輸增加約三分之一大小。建議測試片每部 5 至 20 MiB、單人依序製作，每次只製作一部短片。不可依賴 Render 暫存磁碟保存資料。大量使用前先做好容量配額、獨立物件儲存與異步製片規劃。

## 第一步　私人 GitHub 備份

1. 用 11446043-boop 登入 [GitHub 建立專案](https://github.com/new)。Owner 選 11446043-boop，名稱填 **focusflow-ai-private-backup**，選 **Private**。不加入 README、授權或 .gitignore，保留空庫。進入新專案 Settings → Actions → General → Disable actions → Save。確認沒有部署或 Webhook 連動。只授權 Render 讀取這個新庫。既有公開專案與 main 完全不動。
2. 安裝 [Git](https://git-scm.com/download/win)、[GitHub CLI](https://cli.github.com/) 和 [Node.js 24](https://nodejs.org/)。將本次展示部署包全部解壓縮。在有 FocusFlow-showcase.bundle 的資料夾按右鍵 → 在終端機中開啟。使用 PowerShell 逐行執行。GitHub CLI 登入選 GitHub.com、HTTPS、瀏覽器授權。若 CLI 提示需要 workflow 權限，先確認允許保存既有工作流程檔。不要將登入代碼傳給別人。

```powershell
git clone --bare FocusFlow-showcase.bundle backup.git
git clone backup.git review
cd backup.git
node ../review/scripts/private-plan.mjs
gh auth login
gh auth setup-git
node ../review/scripts/private-plan.mjs --verify-private
```

3. 工具檢查 v1.1.0、16 個分支與標籤的歷史、目的地名稱、私人狀態、空庫、管理權限和 Actions。它只列印指令。若失敗先停下，不要強制推送。GitHub CLI 需支援 isEmpty 欄位。若有 Git 自訂網址重寫或代理，先核對目的地。
4. **只有授權私人備份後**，重新檢查目標仍為 Private 空庫，複製工具輸出的整行 git push --atomic 指令自行執行。成功後在 GitHub Branches 確認 deploy/showcase-1.1 與 feature/v1.1-showcase，Tags 確認 v1.1.0 指向 d5b9cf0。工具不推 main、不使用 force。若目的地已存在資料請停止。原始碼 ZIP 不含 Git 歷史，需使用本次 Bundle。完整歷史含作者資訊，請保持私人。
5. 保留原始 Bundle 的離線副本。Git 備份無法取代資料庫備份。

## 第二步　新建獨立資料庫

1. 開啟 [Neon Console](https://console.neon.tech/) → New Project，確認 Free，建立專題展示專用的新專案，選 PostgreSQL 16 和接近 Render 的區域。請勿使用正式庫的分支或複製資料。
2. 在新專案的 Databases 或 Branches → Roles & Databases 新增空資料庫 **focusflow_showcase**。選擇具有建立 vector 擴充套件權限的專用擁有者。勿事先匯入任何資料表。
3. 點 Connect → 選這個新庫及角色 → 關閉 Connection pooling → 取得直接連線 URI。只在 Render 的 SHOWCASE_DATABASE_URL 祕密欄位貼入從 postgresql 開始到 /focusflow_showcase 結尾的部分，去掉問號及後方查詢字串，保留密碼原有的百分比編碼。程式會對遠端強制 TLS verify-full，請勿關閉憑證驗證。若服務要求額外參數或通道綁定，先停止並調整客戶端。
4. 展示程式拒絕同時設定 DATABASE_URL、不同庫名或已存在一般資料表且無展示標記的 public schema。首次啟動在同一筆交易建立 001 至 011、三角色及合成教材。後續重啟會核對標記與遷移。請勿手動偽造標記。若發生錯誤先查 Logs，不要重設其他資料庫。

## 第三步　取得受限 HTTPS 網址

**套用 Blueprint 會建立網際網路可達的服務。即使有密碼保護，仍須先取得對外展示授權。**

1. 開啟 [Render Dashboard](https://dashboard.render.com/) → New → Blueprint，連接私人庫，分支選 deploy/showcase-1.1。Blueprint Path 填 **render-showcase.yaml**。不要選舊的 render.yaml。若看不到自訂路徑，改用下方手動方式。
2. 確認只會新增 **focusflow-ai-showcase** 一個 Free Web Service，Docker、啟動指令 node online.js、健康檢查 /api/health、Auto Deploy Off。輸入 SHOWCASE_DATABASE_URL。確認成本、服務範圍及公開授權後才按 Apply。若名稱已被使用，請另選唯一測試名稱，不能覆寫既有服務。
3. 手動替代方式為 New → Web Service → 選私人庫、上述分支、Docker、Free、Advanced → Docker Command 填 node online.js。依下表加入變數，設定健康檢查及關閉自動部署。不要連接正式站的 Environment Group。不要用預設 node server.js 啟動展示站。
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

首次登入各角色後到個人中心更改密碼並妥善保存。帳號密碼以 scrypt 雜湊儲存，重啟不會重設。更改環境中的初始化密碼不會重設現有帳號。展示站停用自行註冊、忘記及重設密碼。管理員務必保管新密碼。登出網站後關閉全部無痕視窗以清除瀏覽器入口認證，展示結束後輪替入口密碼或暫停服務。請勿在此站存放真實學生資料。

## 第四步　串接外部服務

先完成網站三角色驗收，這一步可稍後處理。請在新站 Environment 設定 APP_URL 為實際 HTTPS 來源，不含路徑、參數或末尾斜線。變更後僅重新啟動新測試站。

- **Gemini**　開啟 [Google AI Studio](https://aistudio.google.com/apikey) → Create API key → 選獨立測試專案。在 [模型清單](https://ai.google.dev/gemini-api/docs/models) 及 [費率](https://ai.google.dev/gemini-api/docs/pricing) 核對可用模型、免費額度與資料條款。只將金鑰存入 GEMINI_API_KEY。GEN_MODEL 選支援 generateContent 的型號，EMBED_MODEL 需支援 batchEmbedContents 及 768 維。現有預設值可能已改版。管理員 → 服務設定 → 測試連線。此操作可能計入用量。再由教師重新匯入合成字幕建立向量，學生測試語意問答、時間戳及跨課拒絕。單純開啟服務不會自動把舊字幕向量化。
- **LINE**　到 [LINE 官方帳號管理](https://manager.line.biz/) 選獨立測試帳號 → 設定 → Messaging API → 啟用，再到 [LINE Developers](https://developers.line.biz/console/) → Provider → Messaging API Channel。Basic settings 的 Channel secret 放入 LINE_SECRET，Messaging API 的 Channel access token 放入 LINE_TOKEN。後台先測試機器人資訊。Webhook URL 填實際 HTTPS 網址加 /line/webhook，按 Verify，成功後開 Use webhook，依需求開重送並關閉重複自動回覆。學生 → 個人中心 → 取得一次性綁定文字，五分鐘內私訊機器人。依序傳送「課程」、「選課 IM301」、「什麼是主鍵」，核對引用、登入後影片跳轉及解除綁定。手機內建瀏覽器可能再次要求入口密碼。請勿把入口密碼放進網址。免費站休眠與同步模型延遲可能影響回覆，正式使用前須實測。
- **YouTube**　用有權展示、開放嵌入且含字幕的影片。教師 → 課程教材 → 貼網址並選繁體中文字幕，檢查首段、中段與末段時間。學生搜尋及點擊時間戳，驗證另一門課無法取得字幕。平台目前使用第三方字幕讀取套件，供應商可能限制雲端 IP。失敗時使用合法 SRT 或 VTT 匯入，不能保證任何公開影片都能抓取。
- **手機**　使用 HTTPS，iPhone Safari → 分享 → 加入主畫面，Android Chrome → 選單 → 安裝應用程式或加入主畫面。測試桌面圖示啟動、入口密碼、角色登入、播放與續播、旋轉、LINE 深層連結、飛航模式提示、恢復連線及登出。確認離線無法讀取個資或影片。入口 Basic 認證可能影響獨立視窗及 PWA 安裝，需在兩種真機記錄結果，勿為了安裝而移除保護。

## 驗收紀錄與限制

- 本機 39 項回歸測試全數通過。Docker 建置完成。新增 scripts/check-online.sh 使用無外網容器、臨時專屬 PostgreSQL 16.16 與 pgvector 1.0.0，實際驗證 11 版遷移、餘弦距離、三角色登入、Secure/HttpOnly Cookie、課程教材、管理權限、入口保護、停用註冊、無效 Webhook 拒絕、短片輸出和重啟保留三人四課。第一次重啟驗收遇到容器名稱尚未釋放，改用獨立名稱後整套重跑通過。
- Docker 測試要求 Web 容器 512 MiB、0.5 CPU，搭配 Node 24.24.0、FFmpeg 5.1.9，單次短片輸出 55,170 位元組。Node 主程序 VmHWM 約 201 MiB，不含 FFmpeg 子程序及資料庫。無法由此推論 Render 免費機型效能，尚未做滿載壓測。
- 敏感資訊檢查涵蓋歷史文字檔與敏感路徑。命中項目複核為測試設定、文件及本機無密碼連線樣板。未發現明文正式金鑰。自動掃描無法保證所有檔案都不含敏感內容，Git 作者資訊仍須私人保管。
- 尚未驗證 GitHub 私人授權與遠端推送、Render Blueprint 實際套用、外部 PostgreSQL TLS、付費與配額、實際 HTTPS、Google、LINE、YouTube 及手機真機。Render 控制台現有設定未讀取，也未變更。正式資料庫和既有網站均未操作。
- 停止展示時，先停用測試 LINE Webhook、暫停新站並撤銷外部金鑰。依保留需求先完整備份測試庫，再於另一空庫演練還原。不要把資料庫備份或憑證放進 Git。
