// 公開站不載入帳號、資料庫、模型、Webhook 或管理 API。
import express from "express";
import helmet from "helmet";
import { fileURLToPath, pathToFileURL } from "node:url";
import { lessons } from "./scripts/lessons.js";
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
export const app = express();
app.disable("x-powered-by");
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "default-src": ["'self'"],
        "media-src": ["'self'", "blob:"],
        "img-src": ["'self'", "data:"],
        "script-src": ["'self'"],
        "style-src": ["'self'"],
        "form-action": ["'none'"],
        "upgrade-insecure-requests":
          process.env.NODE_ENV === "production" ? [] : null,
      },
    },
  }),
);
app.get("/api/health", (_, res) =>
  res.json({ ok: true, version: "1.2.0", mode: "tour" }),
);
app.get("/lessons.json", (_, res) => res.json(lessons));
for (const name of [
  "mark.svg",
  "icons.svg",
  "app.webmanifest",
  "icon192.png",
  "icon512.png",
  "offline.html",
  "sw.js",
  "lucide-LICENSE.txt",
]) {
  app.get("/" + name, (_, res) => res.sendFile(path("./public/" + name)));
}
for (const name of ["0.webm", "1.webm", "recap.mp4"]) {
  app.get("/media/" + name, (_, res) =>
    res.sendFile(path("./scripts/media/" + name)),
  );
}
app.use(express.static(path("./tour"), { redirect: false }));
app.use((_, res) => res.status(404).json({ error: "展示站沒有此資源" }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  res.status(err.status === 416 ? 416 : 400).end();
});
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  app.listen(Number(process.env.PORT || 3000), "0.0.0.0", () =>
    console.log("FocusFlow AI 免登入展示站 v1.2.0 已啟動"),
  );
