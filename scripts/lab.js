import { addLessons, exemplars } from "./lessons.js";
import { fixtures } from "./course-fixtures.js";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { register } from "../accounts.js";

export async function lab({ mockAI = false, beforeMigrate } = {}) {
  const engine = await PGlite.create({ extensions: { vector } });
  const socket = new PGLiteSocketServer({
    db: engine,
    host: "127.0.0.1",
    port: 0,
  });
  await socket.start();
  for (const name of [
    "GEMINI_API_KEY",
    "SMTP_URL",
    "LINE_SECRET",
    "LINE_TOKEN",
    "APP_URL",
    "JWT_SECRET",
    "RENDER",
    "EMBED_MODEL",
    "GEN_MODEL",
  ])
    delete process.env[name];
  Object.assign(process.env, {
    NODE_ENV: "test",
    PORT: "3000",
    DEMO_LOGIN: "true",
    DATABASE_URL: "postgres://postgres@" + socket.getServerConn() + "/postgres",
  });
  if (mockAI) process.env.GEMINI_API_KEY = crypto.randomUUID();
  const { appServer, db } = await import("../server.js");
  if (beforeMigrate) await beforeMigrate(db, engine);
  await db.migrate();
  const server = appServer.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    engine,
    appServer,
    db,
    url: "http://127.0.0.1:" + server.address().port,
    async close() {
      server.close();
      await db.close();
      await socket.stop();
      await engine.close();
    },
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const quick = process.argv.includes("--local");
  const password = quick
    ? crypto.randomUUID().slice(0, 18)
    : process.env.LAB_PASSWORD;
  if (!password || password.length < 12)
    throw Error("請設定獨立的 LAB_PASSWORD，至少 12 個字元");
  const { db, url, appServer } = await lab();
  for (const [code, name, role] of [
    ["s01", "小晴", "student"],
    ["s02", "小禾", "student"],
    ["s03", "小宇", "student"],
    ["s04", "小洋", "student"],
    ["s05", "小葵", "student"],
    ["s06", "小秋", "student"],
    ["s07", "小羽", "student"],
    ["t01", "林老師", "teacher"],
    ["a01", "系統管理員", "admin"],
    ["t02", "周老師", "teacher"],
  ]) {
    await register(
      db,
      { code, name, role, email: code + "@example.invalid", password },
      role === "admin",
    );
  }
  await db.query(
    "UPDATE ff_users SET role='teacher',review='approved' WHERE code='t01'",
  );
  await fixtures(db);
  await addLessons(db, appServer);
  await exemplars(db);
  console.log("隔離測試站", url);
  if (quick) {
    console.log(
      "本機合成帳號 s01 學生、t01 教師、a01 管理員。此次臨時密碼",
      password,
    );
    if (process.platform === "win32") {
      const { spawn } = await import("node:child_process");
      spawn("explorer.exe", [url], { stdio: "ignore" }).on("error", () =>
        console.log("請手動開啟上方網址"),
      );
    }
  }
}
