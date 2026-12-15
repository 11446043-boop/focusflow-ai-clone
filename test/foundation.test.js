import { once } from "node:events";
import { test, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { local, open } from "../storage.js";
import { transfer } from "../db.js";
import { config } from "../config.js";

const dir = fs.mkdtempSync(os.tmpdir() + "/focusflow-");
delete process.env.DATABASE_URL;
delete process.env.JWT_SECRET;
delete process.env.GEMINI_API_KEY;
Object.assign(process.env, {
  NODE_ENV: "test",
  DATA_FILE: dir + "/local.json",
  DEMO_LOGIN: "true",
});
const { parseManual, chunk, search, appServer } = await import("../server.js");
const id = "abcdefghijk";
const segments = chunk(parseManual("00:00 資料庫\n00:45 機器學習"));
const v = { id, title: "範例", segments };
const data = { [id]: v };
const vec = (i) =>
  Array.from({ length: 768 }, (_, j) => (i === j ? 0.123456789 : 0));
test("字幕格式與時間順序", () => {
  for (const s of [
    "01:00 甲\n00:10 乙",
    "00:60 秒",
    "1:60:00 分",
    "無時間",
    "00:00 甲\n00:00 乙",
  ])
    assert.throws(() => parseManual(s));
  assert.equal(parseManual("[01:02:03] 測試")[0].start, 3723);
});
test("中文單字、雙字、無結果和空白", async () => {
  for (const q of ["機", "學習"])
    assert.deepEqual(
      (await search(v, q)).map((s) => s.start),
      [45],
    );
  assert.deepEqual(await search(v, "天文"), []);
  await assert.rejects(search(v, " "));
});
test("正式設定拒絕弱密鑰、示範登入與缺少資料庫", () => {
  assert.throws(() => config({ NODE_ENV: "production" }));
  assert.throws(() => config({ JWT_SECRET: "短" }));
  assert.throws(() =>
    config({
      NODE_ENV: "production",
      JWT_SECRET: "a".repeat(32),
      DEMO_LOGIN: "true",
    }),
  );
  assert.throws(() => open({ NODE_ENV: "production" }));
  assert.throws(() => config({ PORT: "0" }));
});
test("本機備份、復原、衝突及校驗失敗", async () => {
  const a = local(dir + "/a"),
    b = local(dir + "/b");
  await a.put(data);
  const file = await transfer(a, "backup", null, dir);
  await transfer(b, "restore", file);
  assert.deepEqual(b.all(), data);
  await assert.rejects(b.put({ [id]: { ...v, title: "改" } }));
  const altered = JSON.parse(fs.readFileSync(file));
  altered.text = "{}";
  fs.writeFileSync(file, JSON.stringify(altered));
  await assert.rejects(transfer(b, "restore", file));
  assert.deepEqual(b.all(), data);
});
test("內嵌 PostgreSQL 與 pgvector 遷移、精度、重跑、交易回復及備份往返", async () => {
  const engine = await PGlite.create({ extensions: { vector } });
  const socket = new PGLiteSocketServer({
    db: engine,
    port: 0,
    host: "127.0.0.1",
  });
  await socket.start();
  const db = open({
    DATABASE_URL: "postgres://postgres@" + socket.getServerConn() + "/postgres",
  });
  try {
    await db.migrate();
    await db.migrate();
    await db.health();
    const original = structuredClone(data);
    original[id].segments.forEach((s, i) => (s.embedding = vec(i)));
    const file = dir + "/legacy.json",
      text = JSON.stringify(original, null, 2);
    fs.writeFileSync(file, text);
    for (let i = 0; i < 2; i++) await transfer(db, "import", file, dir);
    assert.equal(fs.readFileSync(file, "utf8"), text);
    assert.deepEqual(await db.list(), [{ id, title: v.title, segments: 2 }]);
    assert.deepEqual(await db.all(), original);
    assert.equal(
      (await db.nearest(await db.get(id), vec(1), 1))[0].s.start,
      45,
    );
    const other = "zzzzzzzzzzz";
    await assert.rejects(db.put({ [other]: { ...v, id: other }, [id]: v }), {
      status: 409,
    });
    assert.deepEqual(await db.all(), original);
    const output = local(dir + "/roundtrip");
    await transfer(output, "restore", await transfer(db, "backup", null, dir));
    assert.deepEqual(output.all(), original);
    await transfer(db, "restore", await transfer(output, "backup", null, dir));
  } finally {
    await db.close();
    await socket.stop();
    await engine.close();
  }
});
const server = appServer.listen(0, "127.0.0.1");
after(() => server.close());
test("網站、健康檢查、權限、搜尋、引用及失敗狀態", async (t) => {
  const request = fetch;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ title: v.title }),
  );
  let token = "";
  async function api(path, status = 200, body) {
    const r = await request(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    assert.equal(r.status, status, path);
    return r.json();
  }
  const home = await request("http://127.0.0.1:" + server.address().port);
  assert.match(await home.text(), /app.js/);
  assert.match(
    await (await request(new URL("/app.js", home.url))).text(),
    /seekTo/,
  );
  await api("health");
  await api("videos", 401);
  const input = { url: id, transcript: "00:00 資料庫\n00:45 機器學習" };
  token = (await api("demo-login", 200, { role: "student" })).token;
  await api("videos", 403, input);
  token = (await api("demo-login", 200, { role: "teacher" })).token;
  await api("videos", 400, { ...input, transcript: "00:99 錯誤" });
  await api("videos", 200, input);
  await api("videos", 409, input);
  const p = "videos/" + id;
  assert.equal((await api(p)).segments.length, 2);
  await api(p + "/search?q=", 400);
  assert.equal((await api(p + "/search?q=機")).results[0].start, 45);
  assert.equal(
    (await api(p + "/ask", 200, { question: "學習" })).sources[0].start,
    45,
  );
  fs.writeFileSync(process.env.DATA_FILE, "{");
  await api("health", 503);
  await api("videos", 500);
  assert.equal(fs.readFileSync(process.env.DATA_FILE, "utf8"), "{");
});

test("模擬 Gemini 建立索引、語意檢索及引用回答", async (t) => {
  process.env.GEMINI_API_KEY = crypto.randomUUID();
  process.env.DATA_FILE = dir + "/ai.json";
  const { appServer } = await import("../server.js?ai");
  const ai = appServer.listen(0, "127.0.0.1");
  await once(ai, "listening");
  t.after(() => ai.close());
  const request = fetch;
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.includes("youtube.com")) return Response.json({ title: "教學" });
    const body = JSON.parse(options.body);
    if (body.requests) {
      calls.push(body.requests[0].taskType);
      return Response.json({
        embeddings: body.requests.map((r, i) => ({
          values: vec(body.requests.length === 1 ? 1 : i),
        })),
      });
    }
    assert.match(body.contents[0].parts[0].text, /0:45/);
    return Response.json({
      candidates: [{ content: { parts: [{ text: "學習 [00:45]" }] } }],
    });
  });
  let token = "";
  async function post(path, body) {
    const res = await request(
      "http://127.0.0.1:" + ai.address().port + "/api/" + path,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(body),
      },
    );
    assert.equal(res.status, 200);
    return res.json();
  }
  token = (await post("demo-login", { role: "admin" })).token;
  assert.equal(
    (
      await post("videos", {
        url: "https://youtu.be/" + id,
        transcript: "00:00 甲\n00:45 乙",
      })
    ).semantic,
    true,
  );
  const result = await post("videos/" + id + "/ask", { question: "其他詞" });
  assert.deepEqual(calls, ["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]);
  assert.equal(result.sources[0].start, 45);
  assert.equal(result.answer, "學習 [00:45]");
});
