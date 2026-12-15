import express from "express";
import { timingSafeEqual, createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { register } from "./accounts.js";
import { fixtures } from "./scripts/course-fixtures.js";
import { addLessons, exemplars, lessons } from "./scripts/lessons.js";

const env = process.env;
const digest = (s) => createHash("sha256").update(s).digest();
async function start() {
  const url = new URL(env.SHOWCASE_DATABASE_URL);
  if (
    env.NODE_ENV !== "production" ||
    env.DATABASE_URL ||
    env.DEMO_LOGIN !== "false" ||
    url.pathname !== "/focusflow_showcase" ||
    url.search ||
    url.hash ||
    !url.password
  )
    throw Error();
  const secrets = [env.SHOWCASE_GATE, env.JWT_SECRET];
  if (
    !secrets.every(
      (s) => s && s.length >= 32 && s.length <= 128 && /^[!-~]+$/.test(s),
    ) ||
    new Set(secrets).size !== 2
  )
    throw Error();
  env.DATABASE_URL = url.href;
  const { appServer, db } = await import("./server.js");
  const {
    rows: [check],
  } = await db.query(
    "SELECT current_database() AS name,to_regclass('public.ff_showcase_marker') AS marker, EXISTS(SELECT 1 FROM pg_tables WHERE schemaname='public') AS used",
  );
  if (check.name !== "focusflow_showcase" || (!check.marker && check.used))
    throw Error();
  const passwords = [
    env.SHOWCASE_STUDENT,
    env.SHOWCASE_TEACHER,
    env.SHOWCASE_ADMIN,
  ];
  if (
    !check.marker &&
    (!passwords.every((s) => s?.length >= 20 && s.length <= 128) ||
      new Set([...secrets, ...passwords]).size !== 5)
  )
    throw Error();
  await db.atomic(async (tx) => {
    await tx.query("SELECT pg_advisory_xact_lock(987129)");
    if (!check.marker)
      await tx.query(
        "CREATE TABLE public.ff_showcase_marker (id integer PRIMARY KEY CHECK(id=1))",
      );
    await tx.migrate();
    if (!check.marker) {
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
      await fixtures(tx);
      await addLessons(tx, appServer);
      await exemplars(tx);
      await tx.query("INSERT INTO public.ff_showcase_marker VALUES (1)");
    }
    if (
      !(await tx.query("SELECT 1 FROM public.ff_showcase_marker WHERE id=1"))
        .rows.length
    )
      throw Error();
  });
  await db.health();
  appServer.locals.samples = new Map(
    lessons.map((_, i) => [
      "labvideo00" + i,
      fileURLToPath(new URL("./scripts/media/" + i + ".webm", import.meta.url)),
    ]),
  );
  appServer.locals.restricted = true;
  const gate = digest(
    "Basic " + Buffer.from("focusflow:" + env.SHOWCASE_GATE).toString("base64"),
  );
  const outer = express();
  outer.disable("x-powered-by");
  outer.set("trust proxy", 1);
  outer.use((req, res, next) => {
    res.set("X-Robots-Tag", "noindex, nofollow");
    res.set("Cache-Control", "private, no-store");
    if (
      (req.method === "GET" && req.path === "/api/health") ||
      (req.method === "POST" && req.path === "/line/webhook")
    )
      return next();
    if (!timingSafeEqual(gate, digest(req.get("authorization") || "")))
      return res
        .set("WWW-Authenticate", 'Basic realm="FocusFlow", charset="UTF-8"')
        .status(401)
        .end();
    if (/^\/api\/(register|forgot|reset)\/?$/i.test(req.path))
      return res.status(403).json({ error: "展示站不開放此操作" });
    next();
  });
  outer.use(appServer);
  outer.listen(Number(env.PORT || 3000), "0.0.0.0", () =>
    console.log("隔離展示站已啟動"),
  );
}
start().catch((e) => {
  console.error(
    "展示站未啟動，請檢查獨立空庫、連線、初始化密碼與遷移",
    e.code?.match(/^[A-Z0-9_]+$/)?.[0] || "",
  );
  process.exit(1);
});
