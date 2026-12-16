// 公開站只載入展示教材與選配服務，不載入正式帳號、資料庫或管理 API。
import express from "express";
import helmet from "helmet";
import { fileURLToPath } from "node:url";
import { lessons } from "./scripts/lessons.js";
const path = (name) => fileURLToPath(new URL(name, import.meta.url));
export function createApp(options = {}) {
  const app = express();
  if ((options.env || process.env).RENDER === "true") app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      referrerPolicy: { policy: "strict-origin-when-cross-origin" },
      contentSecurityPolicy: {
        directives: {
          "default-src": ["'self'"],
          "frame-src": ["https://www.youtube-nocookie.com"],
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
    res
      .set("Cache-Control", "no-store")
      .json({ ok: true, version: "1.6.0", mode: "tour" }),
  );
  // 僅首次使用選配路由時載入，並行請求共用一份限流和登入狀態。
  let services;
  async function loadServices() {
    const [{ createTutor, mountTutor }, { mountLine }, { mountVideo }] = await Promise.all([
      import("./tour-ai.js"),
      import("./tour-line.js"),
      import("./tour-video.js"),
    ]);
    const router = express.Router();
    const tutor = createTutor(options);
    mountVideo(router, options);
    mountTutor(router, tutor, express.json({ limit: "48kb", inflate: false }));
    mountLine(
      router,
      tutor,
      express.raw({ type: "application/json", limit: "128kb", inflate: false }),
      options,
    );
    return router;
  }
  app.use(async (req, res, next) => {
    if (
      !req.path.startsWith("/api/tour/") &&
      !req.path.startsWith("/tour/line/")
    )
      return next();
    try {
      services ??= loadServices();
      (await services)(req, res, next);
    } catch {
      console.warn("展示站選配服務載入失敗");
      res
        .status(503)
        .json({ error: "雲端服務暫時無法使用，可繼續使用本機課程。" });
    }
  });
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
  return app;
}
export const app = createApp();
