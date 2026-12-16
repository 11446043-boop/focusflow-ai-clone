import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../tour-app.js";
import { createTutor } from "../tour-ai.js";
const question = { task: "ask", question: "什麼是外鍵？" };
const reply = (sources = [4]) =>
  Response.json({
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [{ text: JSON.stringify({ answer: "測試回覆", sources }) }],
        },
      },
    ],
  });
function setup(t, more = {}) {
  const directory = mkdtempSync(join(tmpdir(), "ff-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return {
    env: { GEMINI_API_KEY: randomUUID(), ...more },
    directory,
    request: async () => reply(),
  };
}
async function launch(t, opt) {
  const server = createApp(opt).listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return (path, settings) =>
    fetch("http://127.0.0.1:" + server.address().port + path, {
      redirect: "manual",
      ...settings,
    });
}
test("Gemini 五種任務只回傳已核對的字幕來源，密鑰只在請求標頭", async (t) => {
  const opt = setup(t),
    calls = [];
  opt.request = async (url, o) => {
    calls.push({ url, o });
    return reply([1, 1, 999, -1, "2"]);
  };
  const call = await launch(t, opt);
  for (const task of ["ask", "summary", "analysis", "script", "locate"]) {
    const payload = {
      task,
      video: 1,
      duration: 60,
      question: question.question,
    };
    const r = await call("/api/tour/ai", {
      method: "POST",
      headers: { "content-type": "application/json", "x-focusflow": "tour" },
      body: JSON.stringify(payload),
    });
    if (task === "locate") {
      assert.equal(r.status, 429);
      const data = await createTutor(opt).run(payload, "other");
      assert.equal(data.sources[0].t, 8);
      continue;
    }
    const result = await r.json();
    assert.equal(r.status, 200);
    assert.equal(result.sources.length, 1);
    assert.equal(result.sources[0].i, task === "analysis" ? 1 : 0);
    assert.equal(result.sources[0].t, 8);
    assert.ok(!JSON.stringify(result).includes(opt.env.GEMINI_API_KEY));
  }
  assert.equal(calls.length, 5);
  for (const { url, o } of calls) {
    assert.match(
      url,
      /^https:\/\/generativelanguage.googleapis.com\/v1beta\/models\/gemini-.*:generateContent$/,
    );
    assert.equal(o.headers["x-goog-api-key"], opt.env.GEMINI_API_KEY);
    assert.ok(!(url + o.body).includes(opt.env.GEMINI_API_KEY));
  }
  assert.match(calls[3].o.body, /60 秒/);
  assert.doesNotMatch(calls[2].o.body, /姓名可能重複/);
});
test("無金鑰、錯誤來源、超長字幕或任意任務不呼叫外部服務", async (t) => {
  const opt = setup(t);
  let calls = 0;
  opt.request = async () => {
    calls++;
    return reply();
  };
  const call = await launch(t, opt);
  const post = (body, h = {}) =>
    call("/api/tour/ai", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-focusflow": "tour",
        ...h,
      },
      body: JSON.stringify(body),
    });
  assert.equal(
    (await post(question, { "sec-fetch-site": "cross-site" })).status,
    403,
  );
  for (const body of [
    { task: "admin" },
    { task: "ask", question: " " },
    { task: "analysis", video: 8 },
    { task: "script", duration: 75 },
    {
      ...question,
      extra: [{ title: "課程", cues: [{ t: 1, text: "字".repeat(6001) }] }],
    },
  ])
    assert.equal((await post(body)).status, 400);
  await assert.rejects(createTutor({ ...opt, env: {} }).run(question, "a"), {
    status: 503,
  });
  assert.equal((await call("/tour/line/start")).status, 404);
  assert.equal(calls, 0);
});
test("自訂字幕時間依據本次資料，忽略自訂網址與模型設定", async (t) => {
  const opt = setup(t);
  let sent;
  opt.request = async (url, o) => {
    sent = url + o.body;
    return reply([0]);
  };
  const result = await createTutor(opt).run(
    {
      task: "analysis",
      video: 2,
      extra: [
        {
          title: "新影片",
          cues: [{ t: 12, text: "新概念" }],
          url: "private-file",
        },
      ],
      model: "override",
    },
    "a",
  );
  assert.doesNotMatch(sent, /override|private-file/);
  assert.equal(result.sources[0].t, 12);
  assert.equal(result.sources[0].i, 2);
});
test("分鐘與每日額度預扣，重新建立程序仍讀取同一份日用量，跨日恢復", async (t) => {
  const opt = setup(t, { GEMINI_DAILY_LIMIT: "2", GEMINI_RPM: "1" });
  let time = 0;
  opt.now = () => time;
  const tutor = createTutor(opt);
  await tutor.run(question, "a");
  await assert.rejects(tutor.run(question, "a"), { status: 429 });
  time = 61000;
  await tutor.run(question, "a");
  await assert.rejects(createTutor(opt).run(question, "b"), { status: 429 });
  time = 86400000;
  await tutor.run(question, "a");
});
test("上游限額、網路錯誤、無效引用不洩漏回應與金鑰", async (t) => {
  const opt = setup(t);
  for (const [status, request] of [
    [429, async () => new Response(opt.env.GEMINI_API_KEY, { status: 429 })],
    [
      503,
      async () => {
        throw Error(opt.env.GEMINI_API_KEY);
      },
    ],
    [502, async () => reply([666])],
    [503, async () => new Response(opt.env.GEMINI_API_KEY, { status: 403 })],
  ]) {
    await assert.rejects(
      createTutor({ ...opt, request }).run(question, "a"),
      (e) => e.status === status && !e.message.includes(opt.env.GEMINI_API_KEY),
    );
  }
});
test("LINE Login 狀態、PKCE、一次性回呼、簽章、私訊連結、事件去重及解除", async (t) => {
  const opt = setup(t, {
    TOUR_URL: "https://tour.example.invalid",
    LINE_LOGIN_ID: "123",
    LINE_LOGIN_SECRET: randomUUID(),
    LINE_SECRET: randomUUID(),
    LINE_TOKEN: randomUUID(),
  });
  const uid = randomUUID(),
    messages = [];
  let nonce,
    verifier,
    questions = 0;
  opt.request = async (url, o) => {
    if (url.endsWith("/token")) {
      verifier = o.body.get("code_verifier");
      return Response.json({ id_token: randomUUID() });
    }
    if (url.endsWith("/verify"))
      return Response.json({
        iss: "https://access.line.me",
        aud: "123",
        nonce,
        exp: Date.now() / 1000 + 60,
        sub: uid,
      });
    if (url.endsWith("/reply")) {
      messages.push(JSON.parse(o.body).messages[0].text);
      return Response.json({});
    }
    questions++;
    if (questions === 2) {
      const data = JSON.parse(o.body);
      assert.doesNotMatch(data.contents[0].parts[0].text, /姓名可能/);
      return Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    answer: "練習",
                    sources: [1],
                    items: [
                      {
                        question: "外鍵用途？",
                        choices: ["參照", "排序"],
                        correct: 0,
                        why: "參照主鍵",
                        source: 0,
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      });
    }
    return reply();
  };
  const call = await launch(t, opt);
  const start = await call("/tour/line/start");
  const params = new URL(start.headers.get("location")).searchParams;
  nonce = params.get("nonce");
  assert.ok(nonce);
  const cookie = start.headers.get("set-cookie").split(";")[0];
  const path = "/tour/line/callback?code=demo&state=" + params.get("state");
  assert.equal((await call(path)).headers.get("location"), "/#line-error/state");
  const cb = await call(path, { headers: { cookie } });
  assert.equal(cb.headers.get("location"), "/#line");
  assert.equal(
    params.get("code_challenge"),
    createHash("sha256").update(verifier).digest("base64url"),
  );
  assert.equal(
    (await call(path, { headers: { cookie } })).headers.get("location"),
    "/#line-error/used",
  );
  const session = cb.headers
    .getSetCookie()
    .find((s) => s.startsWith("__Host-tour-session"))
    .split(";")[0];
  const status = async () =>
    (await call("/api/tour/status", { headers: { cookie: session } })).json();
  assert.deepEqual(await status(), {
    gemini: true,
    login: true,
    messaging: true,
    linked: true,
  });
  function event(id, valid = true, text = "提問 外鍵") {
    const body = JSON.stringify({
      events: [
        {
          webhookEventId: id,
          replyToken: randomUUID(),
          source: { type: "user", userId: uid },
          message: { type: "text", text },
        },
      ],
    });
    return call("/tour/line/webhook", {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "x-line-signature": valid
          ? createHmac("sha256", opt.env.LINE_SECRET)
              .update(body)
              .digest("base64")
          : "bad",
      },
    });
  }
  assert.equal((await event("one", false)).status, 403);
  assert.equal((await event("one")).status, 200);
  await event("one");
  for (let i = 0; !messages.length && i < 50; i++)
    await new Promise((r) => setTimeout(r, 10));
  assert.equal(messages.length, 1);
  assert.match(messages[0], /#play\/1\/8/);
  for (const [id, text, match] of [
    ["pick", "選片 2", /已選擇/],
    ["quiz", "測驗", /外鍵用途/],
    ["answer", "答案 1", /答對了/],
    ["again", "答案 1", /先輸入/],
  ]) {
    const before = messages.length;
    await event(id, true, text);
    for (let i = 0; i < 50 && messages.length === before; i++)
      await new Promise((r) => setTimeout(r, 10));
    assert.match(messages.at(-1), match);
  }
  await call("/tour/line/logout", {
    method: "POST",
    headers: { cookie: session, "x-focusflow": "tour" },
  });
  assert.equal((await status()).linked, false);
  await event("two");
  assert.match(messages.at(-1), /登入/);
  assert.equal(questions, 2);
});

test("LINE 登入狀態跨程序重啟、並行分頁、遭竄改 Cookie 及安全錯誤分類", async (t) => {
  const opt = setup(t, {
    TOUR_URL: " https://tour.example.invalid/ ",
    LINE_LOGIN_ID: " 123 ",
    LINE_LOGIN_SECRET: randomUUID(),
  });
  let bad = false, exchangeCount = 0;
  opt.request = async (url, o) => {
    assert.equal(o.headers["Content-Type"], "application/x-www-form-urlencoded");
    if (url.endsWith("/token")) {
      exchangeCount++;
      assert.equal(o.body.get("client_id"), "123");
      if (bad) return Response.json({ error: "invalid_client", error_description: "never disclose this" }, { status: 400 });
      return Response.json({ id_token: "test-token" });
    }
    return Response.json({ iss: "https://access.line.me", aud: "123", nonce: o.body.get("nonce"), exp: Date.now() / 1000 + 60, sub: "test-user" });
  };
  const before = await launch(t, opt);
  async function start() {
    const r = await before("/tour/line/start");
    const p = new URL(r.headers.get("location")).searchParams;
    assert.equal(p.get("redirect_uri"), "https://tour.example.invalid/tour/line/callback");
    assert.match(r.headers.get("set-cookie"), /Secure.*SameSite=Lax/i);
    return { path: "/tour/line/callback?code=demo&state=" + p.get("state"), cookie: r.headers.get("set-cookie").split(";")[0] };
  }
  const a = await start(), b = await start(), c = await start();
  assert.notEqual(a.cookie.split("=")[0], b.cookie.split("=")[0]);
  const after = await launch(t, opt); // 新程序不具有前一程序的記憶體狀態。
  const tampered = a.cookie.slice(0, -12) + "AAAAAAAAAAAA";
  assert.equal((await after(a.path, { headers: { cookie: tampered } })).headers.get("location"), "/#line-error/state");
  assert.equal(exchangeCount, 0);
  const success = await after(a.path, { headers: { cookie: a.cookie + "; " + b.cookie } });
  assert.equal(success.headers.get("location"), "/#line");
  const session = success.headers.getSetCookie().find((s) => s.startsWith("__Host-tour-session")).split(";")[0];
  assert.equal((await (await after("/api/tour/status", { headers: { cookie: session } })).json()).linked, true);
  assert.equal((await after(b.path, { headers: { cookie: b.cookie } })).headers.get("location"), "/#line");
  bad = true;
  assert.equal((await after(c.path, { headers: { cookie: c.cookie } })).headers.get("location"), "/#line-error/token-invalid_client");
  assert.equal(exchangeCount, 3);
});

test("展示計量資料表以原子操作限制並行請求，達上限後不再增加", async (t) => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { reserveDaily } = await import("../tour-ai.js");
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(
    "CREATE TABLE public.ff_tour_usage(day date PRIMARY KEY, used integer NOT NULL CHECK(used>0))",
  );
  const results = await Promise.all(
    Array.from({ length: 5 }, () => reserveDaily(db, "2026-01-01", 2)),
  );
  assert.equal(results.filter(Boolean).length, 2);
  assert.equal(await reserveDaily(db, "2026-01-02", 2), true);
  assert.equal(await reserveDaily(db, "2026-01-03", 0), false);
});
test("選用持久計量時，拒絕錯誤設定且不降級到本機計數", async (t) => {
  const opt = setup(t, { TOUR_QUOTA_DATABASE_URL: "invalid" });
  let count = 0;
  opt.request = async () => {
    count++;
    return reply();
  };
  await assert.rejects(createTutor(opt).run(question, "a"), { status: 503 });
  assert.equal(count, 0);
});
