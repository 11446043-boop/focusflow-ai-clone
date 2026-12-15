import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import { lab } from "../scripts/lab.js";
import { register } from "../accounts.js";
const fetchLocal = globalThis.fetch;
const prompts = [];
let embeddings = 0;
const legacy = "oldoldold01";
const original = {
  [legacy]: {
    id: legacy,
    title: "舊影片",
    segments: [{ id: 0, start: 0, end: 5, text: "舊教材" }],
  },
};
async function beforeMigrate(store, engine) {
  await engine.exec(
    "CREATE TABLE ff_migrations(version integer PRIMARY KEY, checksum text NOT NULL)",
  );
  for (const v of [1, 2]) {
    const sql = readFileSync(
      new URL("../migrations/00" + v + ".sql", import.meta.url),
      "utf8",
    );
    await engine.exec(sql);
    await engine.query("INSERT INTO ff_migrations VALUES($1,$2)", [
      v,
      createHash("sha256").update(sql).digest("hex"),
    ]);
  }
  await store.put(original);
}
const { db, url, engine, close } = await lab({ mockAI: true, beforeMigrate });
globalThis.fetch = async (url, opts) => {
  if (url.includes("youtube.com")) return Response.json({ title: "教學影片" });
  const body = JSON.parse(opts.body);
  if (body.requests) {
    embeddings++;
    return Response.json({
      embeddings: body.requests.map(() => ({ values: Array(768).fill(0.2) })),
    });
  }
  prompts.push(body.contents[0].parts[0].text);
  return Response.json({
    candidates: [{ content: { parts: [{ text: "模擬回答 [00:45]" }] } }],
  });
};
after(async () => {
  globalThis.fetch = fetchLocal;
  await close();
});
const people = {};
async function call(who, path, body, status = 200) {
  const r = await fetchLocal(url + "/api/" + path, {
    headers: {
      cookie: people[who]?.cookie || "",
      "Content-Type": "application/json",
      "X-FocusFlow": "1",
    },
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  const d = r.headers.get("content-type")?.includes("csv")
    ? await r.text()
    : await r.json();
  assert.equal(r.status, status, who + " " + path + " " + (d.error || ""));
  if (r.headers.has("set-cookie"))
    d.cookie = r.headers.get("set-cookie").split(";")[0];
  return d;
}
for (const code of ["adm", "tea", "two", "stu", "xyz", "ccc"]) {
  const admin = code === "adm",
    password = randomUUID(),
    role = ["tea", "two"].includes(code) ? "teacher" : "student";
  const { id } = await register(
    db,
    {
      name: "測試" + code,
      code,
      email: code + "@example.invalid",
      password,
      role,
    },
    admin,
  );
  if (role === "teacher")
    await call("adm", "admin/users/" + id, { action: "approve" });
  people[code] = {
    id,
    ...(await call(code, admin ? "admin/login" : "login", {
      login: code,
      password,
    })),
  };
}
const draft = {
  name: "資料庫",
  code: "CS01",
  year: 115,
  term: "上學期",
  schedule: "星期三",
  location: "資管一館",
  category: "資料科學",
  cover: "orbit",
  published: true,
};
const a = (await call("tea", "courses", draft)).id;
const b = (await call("two", "courses", { ...draft, code: "CS02" })).id;
const path = "courses/" + a,
  vid = "abcdefghijk",
  other = "zzzzzzzzzzz";
const join = (code, status = 200, who = "stu") =>
  call(who, "courses/join", { code }, status);
const invite = async (approval = false, quota = 5) =>
  (await call("tea", path + "/invite", { hours: 24, quota, approval })).code;
test("從 001 與 002 升級後舊教材完整且不自動公開", async () => {
  await db.migrate();
  assert.deepEqual(await db.get(legacy), original[legacy]);
  assert.equal((await db.query("SELECT * FROM ff_migrations")).rows.length, 11);
  assert.equal(
    (await db.query("SELECT * FROM ff_course_videos WHERE video=$1", [legacy]))
      .rows.length,
    0,
  );
});
test("課程建立、更新、教師隔離與代碼唯一", async () => {
  await call("tea", path + "/edit", { ...draft, name: "新版" });
  assert.equal((await call("tea", path)).course.name, "新版");
  await call("two", path + "/edit", draft, 403);
  await call("two", path, undefined, 403);
  await call("tea", "courses", draft, 409);
  await call("stu", "courses", draft, 403);
});
test("邀請碼過期、停用、重新產生、額度與重複修課", async () => {
  let code = await invite();
  await db.query("UPDATE ff_course_invites SET expires=now()-interval '1 day'");
  await join(code, 400);
  code = await invite();
  await call("tea", path + "/disable", {});
  await join(code, 400);
  const fresh = await invite(false, 1);
  await join(code, 400);
  await join(fresh);
  await join(fresh, 409);
  await join(fresh, 400, "xyz");
  assert.equal((await call("tea", path)).course.students, 1);
});
test("章節及公告、舊教材預設隔離、管理員指派、教師影片匯入", async () => {
  const chapter = (
    await call("tea", path + "/chapter", { position: 1, title: "第一章" })
  ).id;
  await call("tea", path + "/announce", { title: "教室異動", body: "改教室" });

  await call("stu", "videos/" + legacy, undefined, 403);
  await call("tea", path + "/assign", { video: legacy }, 403);
  assert.equal((await call("adm", "courses/legacy"))[0].id, legacy);
  await call("adm", path + "/assign", { video: legacy, chapter });
  await call("tea", "videos?course=" + a, {
    url: vid,
    transcript: "00:45 課程甲",
    chapter,
  });
  await call("two", "videos?course=" + b, {
    url: other,
    transcript: "00:45 其他課程機密",
  });
  const view = await call("stu", path);
  assert.equal(view.videos.length, 2);
  assert.equal(view.announcements.length, 1);
  assert(!view.roster && !view.invite);
});
test("已修學生只能存取課內逐字稿與影片，禁止修改參數越權", async () => {
  const route = "videos/" + vid + "?course=" + a;
  assert.equal((await call("stu", route)).segments[0].start, 45);
  await call("xyz", route, undefined, 403);
  await call("stu", "videos/" + other + "?course=" + a, undefined, 403);
  await call("stu", "videos?course=" + b, undefined, 403);
  await call("stu", "videos", undefined, 403);
  await call("stu", "videos/" + vid + "/search?q=x", undefined, 403);
  await call("stu", "videos/" + legacy + "/search?q=教材&course=" + a);
  await call(
    "xyz",
    "videos/" + legacy + "/search?q=教材&course=" + a,
    undefined,
    403,
  );
});
test("向量搜尋與 AI 問答限課程，拒絕時不呼叫模型", async () => {
  const before = embeddings;
  await call("stu", "courses/" + b + "/ask", { question: "問題" }, 403);
  await call("xyz", path + "/search?q=課程", undefined, 403);
  await call(
    "stu",
    "videos/" + other + "/ask?course=" + a,
    { question: "問題" },
    403,
  );
  assert.equal(embeddings, before);
  const result = await call("stu", path + "/ask", { question: "課程" });
  assert.equal(result.sources[0].video, vid);
  assert.equal(result.sources[0].start, 45);
  assert.match(prompts.at(-1), /課程甲/);
  assert(!prompts.at(-1).includes("其他課程機密"));
  assert.equal(
    (await call("stu", path + "/search?q=課程")).results[0].video,
    vid,
  );
});
test("封存、草稿隱藏、恢復後教材及修課資料完整", async () => {
  await call("adm", path + "/archive", {});
  await call("stu", path, undefined, 403);
  assert.equal((await call("adm", path)).course.students, 1);
  await call("adm", path + "/restore", {});
  assert.equal((await call("stu", path)).videos.length, 2);
  await call("tea", path + "/edit", { ...draft, published: false });
  await call("stu", path, undefined, 403);
  await call("tea", path + "/edit", draft);
});
test("封面驗證、轉碼、讀寫權限、還原預設與公告隔離", async () => {
  const { default: sharp } = await import("sharp");
  const bytes = await sharp({
    create: { width: 80, height: 40, channels: 3, background: "blue" },
  })
    .png()
    .toBuffer();
  const body = {
    ...draft,
    cover: "custom",
    image: "data:image/png;base64," + bytes.toString("base64"),
  };
  for (const image of [
    "data:image/png;base64,AAAA",
    body.image.replace("png", "jpeg"),
    "data:image/png;base64," + Buffer.alloc(1048577).toString("base64"),
  ])
    await call("tea", path + "/edit", { ...body, image }, 400);
  await call("two", path + "/edit", body, 403);
  await call("tea", path + "/edit", body);
  const read = (who) =>
    fetchLocal(url + "/api/" + path + "/cover", {
      headers: { cookie: people[who].cookie },
    });
  assert.equal((await read("xyz")).status, 403);
  const result = await read("stu");
  assert.equal(result.status, 200);
  const meta = await sharp(Buffer.from(await result.arrayBuffer())).metadata();
  assert.deepEqual([meta.format, meta.width, meta.height], ["webp", 960, 420]);
  assert.ok(
    (await call("stu", "courses")).announcements.some((x) => x.course === a),
  );
  assert.ok(
    !(await call("xyz", "courses")).announcements.some((x) => x.course === a),
  );
  await call("tea", path + "/edit", draft);
  assert.equal((await read("stu")).status, 404);
});
test("移除後撤銷教材及 AI 存取，保留正式帳號，重新申請與審核", async () => {
  const student = people.stu.id;
  await call("tea", path + "/remove", { student });
  await call("stu", "videos/" + vid + "?course=" + a, undefined, 403);
  await call("stu", path + "/ask", { question: "課程" }, 403);
  await call("stu", "me");
  assert.equal((await join(await invite())).status, "pending");
  await call("stu", path, undefined, 403);
  await call("tea", path + "/approve", { student });
  await call("stu", path);
});
test("CSV 預覽、重複檢查、格式與容量、原子匯入及名單匯出", async () => {
  const file = {
    csv: "學號\nxyz\nxyz\nstu\nnotfound",
    filename: "名單.csv",
    mime: "text/csv",
  };
  const result = await call("tea", path + "/preview", file);
  assert.equal(result.rows.filter((r) => r.error).length, 3);
  await call("tea", path + "/import", file, 400);
  assert.equal((await call("tea", path)).course.students, 1);
  for (const change of [
    { filename: "a.exe" },
    { mime: "image/png" },
    { csv: "學號\n" + "x".repeat(65536) },
    { csv: "學號\n" + "xyz\n".repeat(201) },
  ])
    await call("tea", path + "/preview", { ...file, ...change }, 400);
  await call("tea", path + "/import", { ...file, csv: "學號\nxyz\nccc" });
  assert.match(await call("tea", path + "/export"), /xyz/);
  await call("stu", path + "/export", undefined, 403);
});
test("需審核的邀請碼、退回及非授課教師不可取得或匯出名單", async () => {
  const code = (
    await call("two", "courses/" + b + "/invite", {
      hours: 1,
      quota: 1,
      approval: true,
    })
  ).code;
  assert.equal((await join(code, 200, "ccc")).status, "pending");
  await call("ccc", "courses/" + b, undefined, 403);
  await call("tea", "courses/" + b + "/export", undefined, 403);
  await call(
    "tea",
    "courses/" + b + "/approve",
    { student: people.ccc.id },
    403,
  );
  await call("two", "courses/" + b + "/reject", { student: people.ccc.id });
  await call("ccc", "courses/" + b, undefined, 403);
});
test("管理員全站統計、替換教師及操作紀錄", async () => {
  assert.equal((await call("adm", "courses")).list.length, 2);
  await call("adm", path + "/edit", { ...draft, teacher: people.two.id });
  await call("tea", path, undefined, 403);
  const view = await call("two", path);
  assert.equal(view.course.students, 3);
  assert(view.logs.some((r) => r.action.includes("變更授課教師")));
});
test("完整隔離庫快照還原後驗證課程、選課、舊教材與向量", async () => {
  const snapshot = await engine.dumpDataDir("none");
  const restored = await PGlite.create({
    loadDataDir: snapshot,
    extensions: { vector },
  });
  try {
    for (const table of [
      "ff_courses",
      "ff_course_covers",
      "ff_users",
      "ff_migrations",
      "ff_audit",
      "ff_sessions",
      "ff_resets",
      "ff_enrollments",
      "ff_videos",
      "ff_segments",
      "ff_course_videos",
      "ff_course_teachers",
      "ff_chapters",
      "ff_announcements",
      "ff_course_invites",
      "ff_course_log",
    ]) {
      const sql =
        "SELECT row_to_json(t)::text AS record FROM " + table + " t ORDER BY 1";
      assert.deepEqual(
        (await restored.query(sql)).rows,
        (await db.query(sql)).rows,
      );
    }
  } finally {
    await restored.close();
  }
});
test("上傳影片、毫秒字幕、範圍播放與隔離", async () => {
  const input = {
    title: "實習",
    file: readFileSync("scripts/media/0.webm").toString("base64"),
    caption: "WEBVTT\n\n00:01.125 --> 00:03.500\n練習",
  };
  await call("stu", "media/" + b, input, 403);
  await call("two", "media/" + b, { ...input, caption: "錯誤" }, 400);
  const { id } = await call("two", "media/" + b, input);
  assert.equal((await db.get(id)).segments[0].start, 1.125);
  await call("stu", "media/" + id + "?course=" + b, undefined, 403);
  const r = await fetchLocal(url + "/api/media/" + id + "?course=" + b, {
    headers: { cookie: people.two.cookie, range: "bytes=0-3" },
  });
  assert.equal(r.status, 206);
  assert.equal((await r.arrayBuffer()).byteLength, 4);
});
test("LINE 未配置時拒絕綁定與偽造事件", async () => {
  await call("stu", "link", {}, 503);
  const r = await fetchLocal(url + "/line/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: '{"events":[]}',
  });
  assert.equal(r.status, 403);
  const { signed } = await import("../line.js"),
    { createHmac } = await import("node:crypto");
  const key = randomUUID(),
    sig = createHmac("sha256", key).update("測試").digest("base64");
  assert.ok(signed("測試", key, sig));
  assert.ok(!signed("變更", key, sig));
});
test("問題分享、分群及教師隔離", async () => {
  const { groups } = await import("../insights.js");
  assert.equal(
    groups([{ question: "請問主鍵是什麼" }, { question: "什麼是主鍵" }])[0]
      .count,
    2,
  );
  const student = (
    await db.query(
      "SELECT code FROM ff_users JOIN ff_enrollments ON student=id WHERE course=$1 AND status='active'",
      [a],
    )
  ).rows[0].code;
  await call(student, path + "/ask", { question: "主鍵", share: true });
  await call("tea", "insights/" + a, {}, 403);
  assert.equal(
    (await call("two", "insights/" + a, { advice: true })).list.length,
    1,
  );
});
test("腳本授權、模擬分鏡與歷史版本", async () => {
  const p = "scripts/" + b,
    v = { op: "generate", duration: 60, title: "練習" };
  await call("stu", p, v, 403);
  assert.match((await call("two", p, v)).draft, /模擬/);
  for (const body of ["甲", "乙"])
    await call("two", p, { ...v, op: "save", body });
  assert.deepEqual(
    (await call("two", p, { op: "list" })).map((v) => v.body),
    ["乙", "甲"],
  );
});
test("直式短片審核、退回、上下架、禁止越權", async () => {
  const data = {
    title: "短片",
    theme: "wave",
    file: readFileSync("scripts/media/portrait.webm").toString("base64"),
  };
  const p = "publish/" + b;
  await call(
    "two",
    p,
    { ...data, file: readFileSync("scripts/media/0.webm").toString("base64") },
    400,
  );
  const { id } = await call("two", p, data);
  const root = "shorts/" + b,
    route = root + "/" + id;
  await call("tea", route, { status: "approved" }, 403);
  await call("two", route, { status: "live" }, 409);
  await call("two", route, { status: "returned", reason: "調整字幕" });
  const clip = (await call("two", p, data)).id;
  for (const status of ["approved", "live", "offline"])
    await call("two", root + "/" + clip, { status });
  assert.equal((await call("two", root))[0].status, "offline");
});
test("LINE 隔離端對端、一次性代碼、選課、引用與解除", async () => {
  const { createHmac } = await import("node:crypto");
  const key = randomUUID();
  process.env.LINE_SECRET = key;
  process.env.LINE_TOKEN = randomUUID();
  process.env.APP_URL = "https://example.invalid";
  const student = (
    await db.query(
      "SELECT id,role FROM ff_users JOIN ff_enrollments ON student=id WHERE course=$1 AND status='active'",
      [a],
    )
  ).rows[0];
  const code = (await db.query("SELECT code FROM ff_courses WHERE id=$1", [a]))
    .rows[0].code;
  const responses = [],
    origin = url;
  const who = (
    await db.query("SELECT code FROM ff_users WHERE id=$1", [student.id])
  ).rows[0].code;
  const f = globalThis.fetch;
  globalThis.fetch = (u, o) => {
    if (!u.startsWith("https://api.line.me/")) return f(u, o);
    if (u.endsWith("/bot/info")) return Response.json({});
    responses.push(JSON.parse(o.body).messages[0]);
    return Response.json({});
  };
  try {
    const send = async (path, data) => {
      const body = JSON.stringify(data);
      const r = await fetchLocal(origin + path, {
        method: "POST",
        headers: {
          cookie: people[who].cookie,
          "X-FocusFlow": "1",
          "Content-Type": "application/json",
          "x-line-signature": createHmac("sha256", key)
            .update(body)
            .digest("base64"),
        },
        body,
      });
      assert.equal(r.status, 200);
      return r.json();
    };
    const userId = randomUUID();
    async function event(text, webhookEventId = randomUUID()) {
      await send("/line/webhook", {
        events: [
          {
            source: { type: "user", userId },
            message: { type: "text", text },
            webhookEventId,
            replyToken: randomUUID(),
          },
        ],
      });
      return responses.at(-1);
    }
    const pin = (await send("/api/link", {})).message.split("：").at(-1);
    assert.match((await event(pin)).text, /綁定成功/);
    assert.match((await event(pin)).text, /無效/);
    const id = randomUUID();
    assert.equal((await call(who, "link")).bound, true);
    await call("adm", "admin/services", { key: "line", value: "check" });
    assert.ok((await event("課程", id)).text.includes(code));
    const before = responses.length;
    await event("課程", id);
    assert.equal(responses.length, before);
    assert.match((await event("選課 " + code)).text, /已選擇/);
    const result = await event("課程甲");
    assert.equal(result.type, "flex");
    assert.ok(JSON.stringify(result).includes("#lesson=" + a));
    await send("/api/link", { unlink: true });
    assert.match((await event("問題")).text, /綁定帳號/);
  } finally {
    globalThis.fetch = f;
    for (const k of ["LINE_SECRET", "LINE_TOKEN", "APP_URL"])
      delete process.env[k];
  }
});
test("完整資料目錄還原及授權查詢延遲", async () => {
  const snapshot = await engine.dumpDataDir("none");
  const restore = await PGlite.create({
    extensions: { vector },
    loadDataDir: snapshot,
  });
  try {
    for (const t of [
      "ff_media",
      "ff_shorts",
      "ff_scripts",
      "ff_questions",
      "ff_line",
      "ff_events",
    ]) {
      const sql = "SELECT count(*)::int AS n FROM " + t;
      const n = (await db.query(sql)).rows[0].n;
      assert.ok(n > 0);
      assert.equal((await restore.query(sql)).rows[0].n, n);
    }
  } finally {
    await restore.close();
  }
  const times = [];
  for (let i = 0; i < 20; i++) {
    const start = performance.now();
    await call("two", "courses/" + b);
    times.push(performance.now() - start);
  }
  times.sort((x, y) => x - y);
  console.log(
    "本機課程詳情 20 次，中位數與第 95 百分位（毫秒）",
    times[9].toFixed(2),
    times[18].toFixed(2),
  );
});

test("SRT 重新索引及原稿保存", async () => {
  const url = "subtitles/" + b + "/" + other,
    body = { caption: "1\n00:00:05,700 --> 00:00:08,125\n索引" };
  await call("tea", url, body, 403);
  await call("two", url, body);
  assert.equal((await db.get(other)).segments[0].start, 5.7);
  assert.equal(
    (
      await db.query("SELECT payload FROM ff_subtitle_history WHERE video=$1", [
        other,
      ])
    ).rows[0].payload.segments[0].start,
    45,
  );
});
test("分段上傳超過 16 MiB、缺段拒絕、重試、跨段讀取與權限", async () => {
  const base = "media/" + b + "/uploads",
    unit = 4194304,
    size = unit * 4 + 100;
  const { id } = await call("two", base, { size, title: "大影片" });
  const path = base + "/" + id,
    caption = "WEBVTT\n\n00:00.000 --> 00:03.000\n主鍵";
  await call("tea", path, { caption }, 403);
  await call("two", path, { caption }, 409);
  for (const part of [0, 1, 2, 3, 4, 4]) {
    const bytes = Buffer.alloc(part === 4 ? 100 : unit, part);
    if (!part) readFileSync("scripts/media/0.webm").copy(bytes);
    await call("two", path, { file: bytes.toString("base64"), part });
  }
  const movie = await call("two", path, { caption });
  const r = await fetchLocal(url + "/api/media/" + movie.id + "?course=" + b, {
    headers: { cookie: people.two.cookie, range: "bytes=16777214-16777217" },
  });
  assert.equal(r.status, 206);
  assert.deepEqual([...new Uint8Array(await r.arrayBuffer())], [3, 3, 4, 4]);
  await call("tea", "media/" + movie.id + "?course=" + b, undefined, 403);
});
test("實際播放秒數去重、履歷與服務設定權限", async () => {
  const who = (
    await db.query(
      "SELECT code FROM ff_users JOIN ff_enrollments ON student=id WHERE course=$1 AND status='active'",
      [a],
    )
  ).rows[0].code;
  for (let i = 0; i < 2; i++)
    await call(who, "learning/" + vid + "?course=" + a, {
      duration: 100,
      position: 90,
      seconds: [1, 2, 2],
    });
  assert.equal((await call(who, "learning"))[0].seconds, 2);
  await call(who, "admin/services", undefined, 403);
  await call("adm", "admin/services", { key: "ai", value: false });
  assert.equal((await call("adm", "admin/services")).preferences.ai, false);
  await call("adm", "admin/services", { key: "ai", value: true });
});
test("逐句配音直式 MP4 與向量分群", async () => {
  const { groups } = await import("../insights.js");
  assert.equal(
    groups([
      { question: "主鍵", embedding: "[1,0]" },
      { question: "識別", embedding: "[1,0]" },
    ])[0].count,
    2,
  );
  await call("stu", "reel/" + b, { topic: "資料庫" }, 403);
  const r = await fetchLocal(url + "/api/reel/" + b, {
    method: "POST",
    headers: {
      cookie: people.two.cookie,
      "X-FocusFlow": "1",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      topic: "資料庫",
      script: "主鍵是唯一的。學號不能重複。",
    }),
  });
  assert.equal(r.status, 200);
  assert.equal(
    Buffer.from(await r.arrayBuffer()).toString("ascii", 4, 8),
    "ftyp",
  );
});
test("YouTube 指定繁體字幕並保留毫秒", async () => {
  const old = globalThis.fetch;
  globalThis.fetch = async (u, o) =>
    String(u).includes("/timedtext")
      ? new Response('<p t="1234" d="800">教材</p>')
      : String(u).includes("youtubei")
        ? Response.json({
            captions: {
              playerCaptionsTracklistRenderer: {
                captionTracks: [
                  {
                    languageCode: "zh-Hant",
                    baseUrl: "https://www.youtube.com/api/timedtext",
                  },
                ],
              },
            },
          })
        : old(u, o);
  try {
    const id = "youtube0001";
    await call("two", "videos?course=" + b, {
      url: "https://youtu.be/" + id,
      language: "zh-Hant",
    });
    assert.equal((await db.get(id)).segments[0].start, 1.234);
  } finally {
    globalThis.fetch = old;
  }
});

test("隔離連線測試、開關與新增資料還原", async () => {
  const path = "admin/services",
    probe = { key: "ai", value: "check" };
  await call("adm", path, probe);
  await call("adm", path, { key: "ai", value: false });
  await call("adm", path, probe, 400);
  await call("adm", path, { key: "ai", value: true });
  const restore = await PGlite.create({
    extensions: { vector },
    loadDataDir: await engine.dumpDataDir("none"),
  });
  try {
    for (const sql of [
      "SELECT md5(bytes) AS hash FROM ff_parts ORDER BY upload,part",
      "SELECT video FROM ff_uploads ORDER BY id",
      "SELECT watched FROM ff_learning ORDER BY student,course,video",
      "SELECT * FROM ff_preferences ORDER BY key",
    ]) {
      const rows = (await restore.query(sql)).rows;
      assert.ok(rows.length);
      assert.deepEqual(rows, (await db.query(sql)).rows);
    }
  } finally {
    await restore.close();
  }
});
