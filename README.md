# FocusFlow AI 自研版

让长教学影片「可搜寻、可提问、可定位、可回到原始片段」的学习辅助系统。参考课程提供的 FocusFlow AI 系统手册的功能与架构，代码为自行重新实作。

## 功能
- 贴上 YouTube 连结，自动抓字幕并切成约 30 秒片段（保留起讫秒数）
- 语意搜寻：Gemini embedding + 余弦相似度（无 API key 时退回关键字搜寻）
- 自然语言提问：依据检索到的片段回答，并标注时间点
- 点击结果／引用，YouTube 播放器跳转到对应秒数
- Demo 角色卡片一键登入（超级管理员／老师／学生），仅供展示，可用 `DEMO_LOGIN=false` 关闭

## 架构
浏览器 (HTML + YouTube IFrame API) → Express API → YouTube 字幕 → 切片 → Gemini embedding → 本地 JSON 向量库 → 检索 → Gemini 生成回答 + 时间戳

## 本机执行
```bash
npm install
cp .env.example .env   # 填入 GEMINI_API_KEY
node --env-file=.env server.js
```
打开 http://localhost:3000

## 部署（Render）
Render → New → Web Service → 选此仓库，Build `npm install`，Start `node server.js`，在 Environment 填入 `GEMINI_API_KEY`、`JWT_SECRET`、`DEMO_LOGIN=true`。

## 已知限制
- 免费主机的磁盘是暂存的，重启后需重新加入影片
- 部分 YouTube 影片没有字幕，或云端 IP 被限制，此时请在「手动字幕」栏贴上逐字稿
- 向量库为单机 JSON，适合课堂 Demo，不适合大规模使用
