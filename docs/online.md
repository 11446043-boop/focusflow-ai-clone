# FocusFlow AI v1.2.0 免登入展示部署

1. 在 [Render](https://dashboard.render.com/) 只選擇 **focusflow-ai-showcase**，不要操作原本的 focusflow-ai-clone。
2. 核對 GitHub 分支為 `showcase/public-1.1`、Free、Docker、Docker Command 為 `node online.js`、Health Check Path 為 `/api/health`。若原本已如此設定，無須重新建立服務。請勿改用舊 render.yaml 或將 protected.js 對外當免登入入口。
3. 點 Manual Deploy → Deploy latest commit。確認部署的是 v1.2 修正版。若系統要求升級付費方案，請停止。既有 Neon 資料不需要遷移或重設。
4. 等狀態轉成 Live，開啟該服務顯示的 HTTPS 網址，在無痕視窗確認首頁無登入彈窗。網址後加 /api/health 應回傳 ok 為 true、version 為 1.2.0、mode 為 tour。教學影片須可播放並有繁體字幕。/api/admin/users 應回應 404。
5. 學生可搜尋「學號」，教師可將本機教材加入本分頁，管理員可模擬審核與封存。重新整理應恢復原始資料。使用不同分頁確認互不影響。

展示站不使用 Neon、JWT、Gemini、LINE 或管理員密碼。建議確認備份後，將不需要的環境祕密從公開站的服務範圍移開，切勿刪除共用設定或資料庫。受保護系統仍保留於獨立程序，需自行配置受保護的獨立來源。兩個版本勿共用網域、憑證或入口。
