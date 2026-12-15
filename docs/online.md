# FocusFlow AI v1.1.0 上線前操作手冊

**尚未推送或公開展示。** 沿用 [11446043-boop/focusflow-ai-clone](https://github.com/11446043-boop/focusflow-ai-clone) 公開專案。程式以 fb8627e 為部署基礎，規劃新分支 showcase/public-1.1。未修改原站、原資料庫及 main。請勿傳送任何憑證或含有機密的設定截圖。

## 先決定成本

本次無法讀取 Render 價格頁，以下依過去公布的方案估算，未核實現價、額度或所在地稅費。建立前請核對 [Render 價格](https://render.com/pricing)、[免費服務限制](https://render.com/docs/free) 和 [Neon 價格](https://neon.com/pricing)。若沒有免費選項、要求支付或預估金額非零，先停下確認。

|選擇|估算及建議|
|---|---|
|Render Free Web 加 Neon Free|在免費配額內目標每月 US$0。本次設定採用此路徑。免費網頁服務可能閒置約 15 分鐘後休眠，冷啟動可能錯過 LINE 回覆期限。展示前開站並實測，結束後停用。|
|Render Free Web 加 Render Free PostgreSQL|歷來免費資料庫約 1 GB、30 天到期且無受管備份。須確認可指定資料庫名稱、外部 TLS、來源限制和 vector。若未達條件請用 Neon。|
|持續運作的付費方案|過往 Starter Web 約 US$7/月、入門 PostgreSQL 約 US$6/月起，合計約 US$13/月起，另有儲存、頻寬、模型與訊息費。只供估算，未購買。|

展示以少量合成 WebM 為主。應用程式目前把每 4 MiB 一段的影片保存在 PostgreSQL，512 MiB 檔案本身就可能耗盡免費 DB。另須預留索引、寫入日誌、備份與驗證暫存空間。Base64 傳輸增加約三分之一大小。建議測試片每部 5 至 20 MiB、單人依序製作，每次只製作一部短片。不可依賴 Render 暫存磁碟保存資料。大量使用前先做好容量配額、獨立物件儲存與異步製片規劃。

## 第一步　確認公開範圍及現有站台

1. 登入 [Render Dashboard](https://dashboard.render.com/) 選原有網站 → Settings → Build & Deploy，記下 Repository、Branch、Auto-Deploy（On、After CI Checks Passed 或 Off）。再檢查 Previews、Blueprints 的自動同步及其他連接相同來源的服務。只查看，不要改原站或按 Manual Deploy。未確認前不推送。若有追蹤所有分支的自動化、相同分支、未知部署觸發或費用，先停止。
2. 開啟 [GitHub Actions](https://github.com/11446043-boop/focusflow-ai-clone/actions) 及 [Webhooks](https://github.com/11446043-boop/focusflow-ai-clone/settings/hooks)，確認沒有會觸發原站的機制。儲存庫內的基礎驗證工作流程會在 push 執行測試，沒有部署指令。GitHub App 與外部整合仍需擁有人確認。
3. 原始 15 筆提交的作者或提交者欄位含個人電子郵件。公開副本使用 FocusFlow AI 和保留網域 example.invalid，重建同順序、相同時間、相同訊息與相同檔案樹的 15 筆提交，最後再加上公開文件調整。提交雜湊因此改變。原始 Git Bundle 僅供本人離線保管，切勿把原始 Bundle、原始分支、舊標籤或 --all 推上 GitHub。舊版報告內的提交號為原始歷史。既有公開 main 已包含的信箱不會因此移除，若需要處理應另行協調。可在 [GitHub Emails](https://github.com/settings/emails) 啟用 Keep my email addresses private，這只影響後續提交。
4. 若委託代為推送，只需回報原站分支、Auto-Deploy、預覽與 Webhook 檢查結果，並明確授權僅新增 showcase/public-1.1。推送授權與建立對外可達網站的授權分開。未授權時停在本機。
5. 自行核對時，在交付 ZIP 解壓縮目錄使用 [Git](https://git-scm.com/)、[Node.js 24](https://nodejs.org/) 和 [GitHub CLI](https://cli.github.com/)。以下指令只複製本機副本及讀取遠端，沒有推送。GitHub CLI 若未登入可用 gh auth login 選瀏覽器授權。

```powershell
git clone --single-branch --branch showcase/public-1.1 FocusFlow-public-review.bundle review
cd review
node scripts/public-check.mjs
node scripts/public-check.mjs --remote
```

6. 只在通過審核及取得明確授權後，才將經驗證的唯一提交推到新分支。不得使用強制推送、同步全部分支、合併或開啟會觸發預覽的 PR。由於新分支具獨立歷史，不應與 main 合併。核對遠端 SHA 後提供老師 [展示分支首頁](https://github.com/11446043-boop/focusflow-ai-clone/tree/showcase/public-1.1)。此連結在分支推送後才生效。專案根網址仍會顯示 main。

## 第二步　新建獨立資料庫

1. 開啟 [Neon Console](https://console.neon.tech/) → New Project，確認 Free，建立專題展示專用的新專案，選 PostgreSQL 16 和接近 Render 的區域。請勿使用正式庫的分支或複製資料。
2. 在新專案的 Databases 或 Branches → Roles & Databases 新增空資料庫 **focusflow_showcase**。選擇具有建立 vector 擴充套件權限的專用擁有者。勿事先匯入任何資料表。
3. 點 Connect → 選這個新庫及角色 → 關閉 Connection pooling → 取得直接連線 URI。只在 Render 的 SHOWCASE_DATABASE_URL 祕密欄位貼入從 postgresql 開始到 /focusflow_showcase 結尾的部分，去掉問號及後方查詢字串，保留密碼原有的百分比編碼。程式會對遠端強制 TLS verify-full，請勿關閉憑證驗證。若服務要求額外參數或通道綁定，先停止並調整客戶端。
4. 展示程式拒絕同時設定 DATABASE_URL、不同庫名或已存在一般資料表且無展示標記的 public schema。首次啟動在同一筆交易建立 001 至 011、三角色及合成教材。後續重啟會核對標記與遷移。請勿手動偽造標記。若發生錯誤先查 Logs，不要重設其他資料庫。

## 第三步　取得受限 HTTPS 網址

**套用 Blueprint 會建立網際網路可達的服務。即使有密碼保護，仍須先取得對外展示授權。**

1. 開啟 [Render Dashboard](https://dashboard.render.com/) → New → Blueprint，選原本公開庫，分支選 showcase/public-1.1。Blueprint Path 填 **render-showcase.yaml**。不要選舊的 render.yaml。若看不到自訂路徑，改用下方手動方式。
2. 確認只會新增 **focusflow-ai-showcase** 一個 Free Web Service，Docker、啟動指令 node online.js、健康檢查 /api/health、Auto Deploy Off。輸入 SHOWCASE_DATABASE_URL。確認成本、服務範圍及公開授權後才按 Apply。若名稱已被使用，請另選唯一測試名稱，不能覆寫既有服務。
3. 手動替代方式為 New → Web Service → 選原本公開庫、上述分支、Docker、Free、Advanced → Docker Command 填 node online.js。依下表加入變數，設定健康檢查及關閉自動部署。不要連接正式站的 Environment Group。不要用預設 node server.js 啟動展示站。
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
- 尚未驗證 GitHub 遠端推送、Render Blueprint 實際套用、外部 PostgreSQL TLS、付費與配額、實際 HTTPS、Google、LINE、YouTube 及手機真機。Render 控制台現有設定未讀取，也未變更。正式資料庫和既有網站均未操作。
- 停止展示時，先停用測試 LINE Webhook、暫停新站並撤銷外部金鑰。依保留需求先完整備份測試庫，再於另一空庫演練還原。不要把資料庫備份或憑證放進 Git。
