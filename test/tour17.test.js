import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../tour-app.js";
import { catalogPool, createCatalog } from "../tour-catalog.js";

const url = "/api/tour/catalog";
const origin = "https://tour.example.invalid";
const hash = (s) => createHash("sha256").update(s).digest("base64url");
const video = {
  title: "資料表與索引",
  youtube: "testvideo17",
  confirmPublic: true,
  cues: [{ t: 8.25, text: "索引可加速資料搜尋" }],
  shareCaptions: true,
};
async function serve(t, opt) {
  const server = createApp(opt).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, body, cookie = "", headers = {}) =>
    fetch("http://127.0.0.1:" + server.address().port + path, {
      redirect: "manual",
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        origin,
        cookie,
        "content-type": "application/json",
        "x-focusflow": "tour",
        ...headers,
      },
    });
}

test("展示課程只接受獨立身分與 TLS，無設定保留內建教材，錯誤不洩漏連線", async (t) => {
  const base =
    "postgresql://ff_tour_catalog:" +
    randomUUID() +
    "@demo.example.invalid/focusflow_showcase";
  assert.equal(
    catalogPool(base + "?sslmode=require&channel_binding=require").ssl
      .rejectUnauthorized,
    true,
  );
  for (const bad of [
    base + "?sslmode=disable",
    base.replace("ff_tour_catalog", "owner"),
    base.replace("focusflow_showcase", "other"),
    base.replace("demo.example.invalid", "localhost"),
  ])
    assert.throws(() => catalogPool(bad));
  const local = await serve(t, { env: { DATABASE_URL: base } });
  const list = await (await local(url)).json();
  assert.equal(list.courses.length, 2);
  assert.equal(list.publisher, false);
  assert.equal((await local(url, video)).status, 403);
  const broken = await serve(t, {
    env: {},
    catalogDB: {
      query() {
        throw Error(base);
      },
    },
  });
  const error = await broken(url);
  assert.equal(error.status, 503);
  assert.doesNotMatch(await error.text(), /postgres|invalid|ff_tour_catalog/);
  assert.equal((await broken("/api/health")).status, 200);
});

test("網站、PostgreSQL 與 LINE 共用已發布的動態教材", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const ddl = readFileSync(
    new URL("../sql/tour-catalog.sql", import.meta.url),
    "utf8",
  );
  await assert.rejects(db.exec(ddl), /僅可在獨立展示資料庫安裝/);
  await db.exec("ROLLBACK; CREATE ROLE ff_tour_catalog NOINHERIT;");
  // PGlite 內建資料庫固定為 postgres。完整 DDL 另以 check-catalog.sh 在 PostgreSQL 16 驗證。
  await db.exec(
    ddl.replace(
      "current_database() <> 'focusflow_showcase'",
      "current_database() <> 'postgres'",
    ),
  );
  await db.exec("SET ROLE ff_tour_catalog");
  const directory = mkdtempSync(join(tmpdir(), "ff-catalog-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const manager = randomUUID(),
    user = randomUUID();
  const env = {
    TOUR_URL: origin,
    LINE_LOGIN_ID: "123",
    LINE_LOGIN_SECRET: randomUUID(),
    LINE_SECRET: randomUUID(),
    LINE_TOKEN: randomUUID(),
    GEMINI_API_KEY: randomUUID(),
    TOUR_PUBLISHER_HASHES: hash(manager),
  };
  const calls = [],
    messages = [];
  let sub,
    nonce,
    time = Date.now(),
    during;
  const opt = {
    env,
    catalogDB: db,
    now: () => time,
    directory,
    request: async (endpoint, o) => {
      if (endpoint.endsWith("/token"))
        return Response.json({ id_token: randomUUID() });
      if (endpoint.endsWith("/verify"))
        return Response.json({
          iss: "https://access.line.me",
          aud: "123",
          nonce,
          exp: time / 1000 + 60,
          sub,
        });
      if (endpoint.endsWith("/reply")) {
        messages.push(JSON.parse(o.body).messages[0]);
        return Response.json({});
      }
      const data = JSON.parse(o.body);
      calls.push(data.contents[0].parts);
      if (during) await during();
      const properties = data.generationConfig.responseSchema.properties;
      const result = { answer: "已分析", sources: [0] };
      if (properties.observed)
        Object.assign(result, {
          observed: true,
          sources: [{ timestamp: "00:19", text: "影片中的資料表" }],
        });
      if (properties.items)
        result.items = [
          properties.items.items.properties.question
            ? {
                question: "索引用途？",
                choices: ["搜尋", "游泳"],
                correct: 0,
                why: "加速查詢",
                source: 0,
              }
            : { topic: "索引結構", points: ["搜尋", "排序"], source: 0 },
        ];
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: { parts: [{ text: JSON.stringify(result) }] },
          },
        ],
      });
    },
  };
  const call = await serve(t, opt);
  async function signin(who) {
    sub = who;
    const start = await call("/tour/line/start");
    const params = new URL(start.headers.get("location")).searchParams;
    nonce = params.get("nonce");
    const cb = await call(
      "/tour/line/callback?code=test&state=" + params.get("state"),
      null,
      start.headers.get("set-cookie").split(";")[0],
    );
    assert.equal(cb.headers.get("location"), "/#line");
    return cb.headers
      .getSetCookie()
      .find((c) => c.startsWith("__Host-tour-session="))
      .split(";")[0];
  }
  const teacher = await signin(manager),
    student = await signin(user);
  async function line(text) {
    const body = {
      events: [
        {
          webhookEventId: randomUUID(),
          source: { userId: user, type: "user" },
          replyToken: randomUUID(),
          message: { type: "text", text },
        },
      ],
    };
    const signature = createHmac("sha256", env.LINE_SECRET)
      .update(JSON.stringify(body))
      .digest("base64");
    assert.equal(
      (
        await call("/tour/line/webhook", body, "", {
          "x-line-signature": signature,
        })
      ).status,
      200,
    );
    for (let n = 0; n < 200 && !messages.length; n++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(messages.length, "未收到 LINE 回覆");
    return messages.shift().text;
  }
  await t.test(
    "管理者需有效登入、授權、來源與公開同意，訪客及一般 LINE 帳號不可越權",
    async () => {
      assert.equal(
        (await (await call(url, null, teacher)).json()).publisher,
        true,
      );
      assert.deepEqual(
        await (await call(url + "/identity", null, student)).json(),
        { identity: hash(user) },
      );
      for (const cookie of [
        "",
        student,
        "__Host-tour-session=" + hash(manager),
      ]) {
        assert.equal(
          (await call(url, { ...video, role: "admin" }, cookie)).status,
          403,
        );
        assert.equal((await call(url + "/3/withdraw", {}, cookie)).status, 403);
      }
      for (const headers of [
        { origin: "https://other.example.invalid" },
        { "x-focusflow": "" },
        { "sec-fetch-site": "cross-site" },
      ])
        assert.equal((await call(url, video, teacher, headers)).status, 403);
      for (const change of [
        { confirmPublic: false },
        { shareCaptions: false },
        { youtube: "https://invalid" },
        { cues: [{ t: -1, text: "x" }] },
      ])
        assert.equal(
          (await call(url, { ...video, ...change }, teacher)).status,
          400,
        );
      assert.equal((await call(url + "/1/withdraw", {}, teacher)).status, 400);
      assert.equal((await (await call(url)).json()).courses.length, 2);
    },
  );
  await t.test(
    "跨程序重讀、避免重複發布，公開欄位不含身分與私人資料",
    async () => {
      const first = await call(url, { ...video, notes: "私人筆記" }, teacher);
      assert.deepEqual(await first.json(), { id: 3, title: video.title });
      assert.equal((await call(url, video, teacher)).status, 409);
      const other = await serve(t, opt);
      const response = await other(url);
      assert.equal(response.headers.get("cache-control"), "no-store");
      const list = await response.json();
      assert.equal(list.publisher, false);
      assert.deepEqual(list.courses[2], { id: 3, title: video.title });
      assert.deepEqual(await (await other(url + "/3")).json(), {
        id: 3,
        title: video.title,
        youtube: video.youtube,
        cues: video.cues,
      });
      assert.equal((await other(url + "/3/withdraw", {}, teacher)).status, 403);
      assert.equal(
        (await call(url + "/3/ai", { task: "summary" })).status,
        400,
      );
      const ai = await call(url + "/3/ai", {
        consent: true,
        task: "summary",
        youtube: { id: "forgedvideo" },
        extra: ["其他字幕"],
      });
      assert.equal((await ai.json()).sources[0].t, 8.25);
      assert.match(JSON.stringify(calls[0]), /索引可加速/);
      assert.doesNotMatch(JSON.stringify(calls[0]), /其他字幕|forgedvideo/);
    },
  );
  await t.test(
    "LINE 動態選片、問答、摘要、心智圖、定位與測驗沿用用量限制",
    async () => {
      assert.match(await line("課程"), /選片 3　資料表與索引/);
      assert.match(await line("選片 3"), /資料表與索引/);
      for (const task of ["提問 索引", "摘要", "定位 索引", "心智圖"]) {
        const message = await line(task);
        assert.match(message, /#course\/3\/8\.25/);
        if (task === "心智圖") assert.match(message, /索引結構/);
      }
      assert.match(await line("測驗"), /頻繁/);
      time += 61000;
      assert.match(await line("測驗"), /索引用途/);
      assert.match(await line("答案 1"), /答對.*[\s\S]*#course\/3\/8\.25/);
      assert.ok(
        calls.every((part) => JSON.stringify(part).includes("索引可加速")),
      );
    },
  );
  await t.test(
    "下架中止未完成的分析，舊連結和已選影片立即失效，重新發布使用新編號",
    async () => {
      during = async () => {
        await call(url + "/3/withdraw", {}, teacher);
      };
      assert.equal(
        (await call(url + "/3/ai", { task: "summary", consent: true })).status,
        404,
      );
      during = null;
      assert.equal((await call(url + "/3")).status, 404);
      const count = calls.length;
      assert.match(await line("摘要"), /已下架/);
      assert.equal(calls.length, count);
      assert.doesNotMatch(await line("課程"), /選片 3/);
      const repost = await call(
        url,
        { ...video, cues: [], shareCaptions: false },
        teacher,
      );
      const { id } = await repost.json();
      assert.ok(id > 3);
      assert.match(await line("選片 " + id), /估計/);
      assert.match(await line("摘要"), new RegExp("#course/" + id + "/19"));
      assert.ok(calls.at(-1)[0].fileData.fileUri.endsWith(video.youtube));
    },
  );
  await t.test("清單分頁與長片段落切換，登出後不能再發布", async () => {
    const catalog = createCatalog(opt);
    for (let i = 0; i < 6; i++)
      await catalog.publish(hash(manager), {
        ...video,
        youtube: "testvideo0" + i,
      });
    const entry = await catalog.publish(hash(manager), {
      ...video,
      youtube: "longvideo17",
      cues: Array.from({ length: 101 }, (_, t) => ({ t, text: "片段" + t })),
    });
    assert.match(await line("課程 2"), /2 \/ 2/);
    assert.match(await line("選片 " + entry.id), /1 \/ 2/);
    assert.match(await line("段落 2"), /2 \/ 2/);
    assert.match(
      await line("定位 片段"),
      new RegExp("#course/" + entry.id + "/100"),
    );
    assert.equal((await call("/tour/line/logout", {}, teacher)).status, 204);
    assert.equal((await call(url, video, teacher)).status, 403);
  });
});
