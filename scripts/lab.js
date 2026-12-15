import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { register } from "../accounts.js";

export async function lab() {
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
  const { appServer, db } = await import("../server.js");
  await db.migrate();
  const server = appServer.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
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
  const password = process.env.LAB_PASSWORD;
  if (!password || password.length < 12)
    throw Error("請設定獨立的 LAB_PASSWORD，至少 12 個字元");
  const { db, url } = await lab();
  for (const [code, name, role] of [
    ["s01", "小晴", "student"],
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
  console.log("隔離測試站", url);
}
