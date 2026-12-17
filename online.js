// 展示站唯一啟動入口。先建立監聽，核心路由可用後才通過健康檢查。
import { createServer } from "node:http";
import { access } from "node:fs/promises";

const start = performance.now();
function log(message) {
  console.log(
    `[展示站 +${Math.round(performance.now() - start)}ms] ${message}`,
  );
}
function fail(stage, error) {
  const code = String(error?.code || "");
  console.error(
    `[展示站] ${stage}失敗 ${/^[A-Z0-9_]{1,50}$/.test(code) ? code : "請確認映像檔與啟動指令"}`,
  );
  process.exit(1);
}
const port = Number(process.env.PORT || 10000);
if (!Number.isInteger(port) || port < 1 || port > 65535) fail("連接埠設定");
let app;
const server = createServer((req, res) => {
  if (app) return app(req, res);
  res.writeHead(503, { "Retry-After": "1", "Cache-Control": "no-store" });
  res.end();
});
server.on("error", (err) => fail("監聽", err));
log("開始啟動 v1.7.0");
server.listen(port, "0.0.0.0", async () => {
  log(`已監聽 0.0.0.0:${port}`);
  const timeout = setTimeout(() => fail("載入核心逾時"), 15000);
  try {
    await Promise.all(
      [
        "index.html",
        "tour.js",
        "tour.css",
        "youtube.js",
        "study.js",
        "catalog.js",
        "exports.js",
        "lesson0.mp4",
      ].map((file) => access(new URL("./tour/" + file, import.meta.url))),
    );
    app = (await import("./tour-app.js")).app;
    clearTimeout(timeout);
    log("首頁與 /api/health 已就緒");
  } catch (error) {
    fail("載入核心", error);
  }
});
process.on("SIGTERM", () => {
  log("收到停止通知");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
});
