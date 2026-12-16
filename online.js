import express from "express";
import { createHash } from "node:crypto";
import { parseCookie } from "cookie";
import { fileURLToPath } from "node:url";
import { register } from "./accounts.js";
import { fixtures } from "./scripts/course-fixtures.js";
import { addLessons, exemplars, lessons } from "./scripts/lessons.js";

const env = process.env;
const digest = (s) => createHash("sha256").update(s).digest("hex");
import { showcaseURL, checkSecrets, failure } from "./showcase-db.js";
import { once } from "node:events";
let stage = "執行環境";
function step(name) {
  stage = name;
  console.log("[展示站]", stage);
}
async function start() {
  step("環境檢查：NODE_ENV、DEMO_LOGIN、不得設定 DATABASE_URL");
  if (
    env.NODE_ENV !== "production" ||
    env.DATABASE_URL !== undefined ||
    env.DEMO_LOGIN !== "false"
  )
    throw Error();
  step("展示庫網址：請核對 SHOWCASE_DATABASE_URL、庫名及安全參數");
  const url = showcaseURL(env.SHOWCASE_DATABASE_URL);
  const secrets = [env.SHOWCASE_GATE, env.JWT_SECRET];
  step("入口密碼及 JWT_SECRET：各 32 至 128 個非空白可見 ASCII 字元且不可重複");
  checkSecrets(secrets, 32);
  env.DATABASE_URL = url.href;
  step("載入服務與連接埠設定");
  const { appServer, db } = await import("./server.js");
  step(
    url.hostname.split(".")[0].endsWith("-pooler")
      ? "資料庫連線與認證（Neon 連線池）"
      : "資料庫連線與認證",
  );
  await db.atomic(async (tx) => {
    step("獨立展示庫與初始化標記檢查");
    await tx.query("SET LOCAL statement_timeout = '20s'");
    await tx.query("SELECT pg_advisory_xact_lock(987129)");
    const {
      rows: [check],
    } = await tx.query(
      "SELECT current_database() AS name,to_regclass('public.ff_showcase_marker') AS marker, EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='public') AS used",
    );
    if (check.name !== "focusflow_showcase" || (!check.marker && check.used))
      throw Error();
    if (check.marker) {
      if (
        !(await tx.query("SELECT 1 FROM public.ff_showcase_marker WHERE id=1"))
          .rows.length
      )
        throw Error();
    } else {
      step(
        "首次初始化：SHOWCASE_STUDENT、SHOWCASE_TEACHER、SHOWCASE_ADMIN 各 20 至 128 個非空白可見 ASCII 字元，五組密鑰皆須不同",
      );
      checkSecrets(
        [
          ...secrets,
          env.SHOWCASE_STUDENT,
          env.SHOWCASE_TEACHER,
          env.SHOWCASE_ADMIN,
        ],
        20,
      );
    }
    step("pgvector 可用性與建立權限");
    await tx.query("CREATE EXTENSION IF NOT EXISTS vector");
    await tx.query("SELECT '[1,0]'::vector <=> '[1,0]'::vector");
    if (!check.marker)
      await tx.query(
        "CREATE TABLE public.ff_showcase_marker (id integer PRIMARY KEY CHECK(id=1))",
      );
    await tx.migrate((v) =>
      step("資料庫遷移與校驗 " + String(v).padStart(3, "0")),
    );
    if (!check.marker) {
      step("建立三角色展示帳號");
      const passwords = [
        env.SHOWCASE_STUDENT,
        env.SHOWCASE_TEACHER,
        env.SHOWCASE_ADMIN,
      ];
      for (const [i, [code, name, role]] of [
        ["s01", "展示學生", "student"],
        ["t01", "展示教師", "teacher"],
        ["a01", "展示管理員", "admin"],
      ].entries()) {
        await register(
          tx,
          {
            code,
            name,
            role,
            email: code + "@example.invalid",
            password: passwords[i],
          },
          role === "admin",
        );
      }
      await tx.query(
        "UPDATE ff_users SET role='teacher',review='approved' WHERE code='t01'",
      );
      step("寫入合成教材");
      await fixtures(tx);
      await addLessons(tx, appServer);
      await exemplars(tx);
      await tx.query("INSERT INTO public.ff_showcase_marker VALUES (1)");
    }
    step("提交展示庫交易");
  });
  step("資料庫健康檢查");
  await db.health();
  appServer.locals.samples = new Map(
    lessons.map((_, i) => [
      "labvideo00" + i,
      fileURLToPath(new URL("./scripts/media/" + i + ".webm", import.meta.url)),
    ]),
  );
  appServer.locals.restricted = true;
  const publicFiles = new Set([
    "/", "/index.html", "/404.html", "/offline.html", "/app.webmanifest",
    "/app.js", "/courses.js", "/experience.js", "/pwa.js", "/shorts.js",
    "/showcase.js", "/studio.js", "/sw.js", "/theme.js", "/tools.js",
    "/courses.css", "/design.css", "/studio.css", "/style.css",
    "/atlas.svg", "/horizon.svg", "/icons.svg", "/mark.svg", "/orbit.svg",
    "/wave.svg", "/icon192.png", "/icon512.png", "/lucide-LICENSE.txt",
  ]);
  const outer = express();
  outer.disable("x-powered-by");
  outer.set("trust proxy", 1);
  outer.use(async (req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    res.set("Cache-Control", "private, no-store");
    if (/^\/api\/(register|forgot|reset)\/?$/i.test(req.path))
      return res.status(403).json({ error: "展示站不開放此操作" });
    if (
      (["GET", "HEAD"].includes(req.method) && publicFiles.has(req.path)) ||
      (req.method === "GET" && ["/api/health", "/api/demo-users"].includes(req.path)) ||
      (req.method === "POST" && ["/api/login", "/api/admin/login", "/api/logout", "/line/webhook"].includes(req.path))
    ) return next();
    const token = parseCookie(req.headers.cookie || "")["__Host-ff"];
    if (!token || !/^[a-f0-9]{64}$/.test(token))
      return res.status(401).json({ error: "請先登入" });
    try {
      const { rows } = await db.query(
        "SELECT 1 FROM ff_sessions JOIN ff_users ON uid=id WHERE digest=$1 AND expires>now() AND active",
        [digest(token)],
      );
      if (!rows.length) return res.status(401).json({ error: "請重新登入" });
      next();
    } catch {
      return res.status(503).json({ error: "登入服務暫時無法使用" });
    }
  });
  outer.use(appServer);
  step("啟動 HTTP 服務");
  const server = outer.listen(Number(env.PORT || 3000), "0.0.0.0");
  await once(server, "listening");
  step("隔離展示站已啟動");
}
start().catch((e) => {
  console.error(failure(stage, e));
  process.exit(1);
});
