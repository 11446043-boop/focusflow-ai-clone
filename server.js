import { reels } from "./reel.js";
import { enabled, showcase } from "./showcase.js";
import { shorts } from "./shorts.js";
import { scripts } from "./scripts-api.js";
import { record, insights } from "./insights.js";
import { line } from "./line.js";
import { media, subtitles } from "./media.js";
import {
  access,
  videoList,
  courses,
  scopeVideos,
  allowedVideos,
  attachVideo,
} from "./courses.js";
import { accounts } from "./accounts.js";
import express from "express";
import jwt from "jsonwebtoken";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { config } from "./config.js";
import { open } from "./storage.js";
import { pathToFileURL } from "node:url";
import { YoutubeTranscript } from "youtube-transcript";

const app = express();
export const appServer = app;
const { port: PORT, secret: SECRET, demo: requestedDemo } = config(process.env);
export const db = open();
const DEMO_ON = requestedDemo && !db.transaction;
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        "script-src": [
          "'self'",
          "https://www.youtube.com",
          "https://s.ytimg.com",
        ],
        "frame-src": ["https://www.youtube.com"],
        "media-src": ["'self'", "blob:"],
        "upgrade-insecure-requests":
          process.env.NODE_ENV === "production" ? [] : null,
      },
    },
  }),
);
const normalJSON = express.json({
    verify: (req, res, b) => {
      if (req.path === "/line/webhook") req.raw = b;
    },
    limit: "2mb",
  }),
  bigJSON = express.json({ limit: "23mb", inflate: false });
app.use((req, res, next) =>
  req.method === "POST" && ["media", "publish"].includes(req.path.split("/")[2])
    ? next()
    : normalJSON(req, res, next),
);
app.use(express.static("public"));
app.get("/api/health", async (req, res) => {
  try {
    await db.health();
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false, error: "資料儲存服務無法使用" });
  }
});
if (process.env.RENDER === "true") app.set("trust proxy", 1);
app.use(
  "/api",
  rateLimit({
    skip: (req) =>
      /^\/media\/[a-f0-9-]+\/uploads\/[a-f0-9-]+$/.test(req.path) &&
      req.method === "POST",
    windowMs: 60000,
    limit:
      process.env.NODE_ENV === "test" && process.env.NODE_TEST_CONTEXT
        ? 250
        : 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: "請稍後再試" },
  }),
);
function invalid(message) {
  throw Object.assign(Error(message), { status: 400, publicMessage: message });
}

const KEY = process.env.GEMINI_API_KEY?.trim();
const EMBED_MODEL = process.env.EMBED_MODEL || "gemini-embedding-001";
const GEN_MODEL = process.env.GEN_MODEL || "gemini-2.5-flash";
const GL = "https://generativelanguage.googleapis.com/v1beta";

const DEMO_USERS = {
  admin: { name: "超級管理員", role: "admin" },
  teacher: { name: "王老師", role: "teacher" },
  student: { name: "小明同學", role: "student" },
};
app.get("/api/demo-users", (req, res) =>
  res.json({
    lab: !!app.locals.samples,
    restricted: !!app.locals.restricted,
    enabled: DEMO_ON,
    formal: !!db.transaction,
    users: DEMO_ON ? DEMO_USERS : {},
  }),
);
app.post("/api/demo-login", (req, res) => {
  if (!DEMO_ON) return res.status(403).json({ error: "Demo 登入未開啟" });
  const role = req.body?.role;
  const u =
    typeof role === "string" &&
    Object.hasOwn(DEMO_USERS, role) &&
    DEMO_USERS[role];
  if (!u) return res.status(400).json({ error: "角色不存在" });
  const token = jwt.sign(u, SECRET, { expiresIn: "12h" });
  res.json({ token, user: u });
});
const demoAuth =
  (...roles) =>
  (req, res, next) => {
    try {
      if (!DEMO_ON) return res.status(401).json({ error: "示範登入已關閉" });
      const t = (req.headers.authorization || "").replace("Bearer ", "");
      req.user = jwt.verify(t, SECRET, { algorithms: ["HS256"] });
      if (roles.length && !roles.includes(req.user.role))
        return res.status(403).json({ error: "權限不足" });
      next();
    } catch {
      res.status(401).json({ error: "請先登入" });
    }
  };

const auth = db.transaction ? accounts(app, db) : demoAuth;
// ---------- Gemini ----------
async function gpost(path, body) {
  if (!(await enabled(db, "ai"))) throw Error("Gemini 已停用");
  const r = await fetch(`${GL}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error("AI 服務暫時無法使用");
  return r.json();
}
async function embedTexts(texts, taskType) {
  const out = [];
  for (let i = 0; i < texts.length; i += 50) {
    const batch = texts.slice(i, i + 50);
    const d = await gpost(`models/${EMBED_MODEL}:batchEmbedContents`, {
      requests: batch.map((t) => ({
        model: `models/${EMBED_MODEL}`,
        content: { parts: [{ text: t }] },
        taskType,
        outputDimensionality: 768,
      })),
    });
    if (
      d.embeddings.length !== batch.length ||
      d.embeddings.some(
        (e) => e.values.length !== 768 || !e.values.every(Number.isFinite),
      )
    )
      throw Error("向量格式錯誤");
    out.push(...d.embeddings.map((e) => e.values));
  }
  return out;
}

// ---------- 字幕、切片 ----------
const extractId = (s) =>
  (s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) ||
    s.match(/^([\w-]{11})$/) ||
    [])[1];

async function fetchCaptions(id, lang) {
  if (lang && !["zh-Hant", "zh-Hans", "en", "ja"].includes(lang))
    invalid("字幕語言錯誤");
  let k = 1;
  const signal = AbortSignal.timeout(18000);
  const raw = await YoutubeTranscript.fetchTranscript(id, {
    lang: lang || undefined,
    fetch: async (url, options) => {
      const r = await fetch(url, { ...options, signal, redirect: "error" });
      if (new URL(url).pathname.includes("timedtext")) {
        const xml = await r.clone().text();
        if (/<p\s+t="\d+"/.test(xml)) k = 1000;
      }
      return r;
    },
  });
  return raw.map((r) => ({
    start: r.offset / k,
    dur: r.duration / k,
    text: r.text.replace(/&amp;#39;|&#39;/g, "'").replace(/&amp;/g, "&"),
  }));
}
export function parseManual(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^\[?(?:(\d+):)?(\d{1,2}):(\d{2})\]?\s+(.+)$/);
    if (!line.trim()) continue;
    if (!m || +m[3] >= 60 || (m[1] !== undefined && +m[2] >= 60))
      invalid("請使用 mm:ss 或 hh:mm:ss 格式");
    const start = (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3];
    if (!Number.isSafeInteger(start + 5) || start <= rows.at(-1)?.start)
      invalid("字幕時間必須依序遞增");
    rows.push({ start, text: m[4] });
  }
  return rows.map((r, i) => ({
    ...r,
    dur: rows[i + 1] ? rows[i + 1].start - r.start : 5,
  }));
}
export function chunk(caps, win = 30) {
  const out = [];
  let cur = null;
  let last = -1;
  for (const c of caps) {
    if (
      !Number.isFinite(c.start) ||
      !Number.isFinite(c.dur) ||
      c.start < 0 ||
      c.start < last ||
      c.dur <= 0
    )
      invalid("字幕時間錯誤");
    last = c.start;
    if (!cur || c.start - cur.start >= win) {
      if (cur) out.push(cur);
      cur = { start: c.start, end: c.start + c.dur, text: c.text };
    } else {
      cur.end = c.start + c.dur;
      cur.text += " " + c.text;
    }
  }
  if (cur) out.push(cur);
  return out.map((c, i) => ({
    id: i,
    start: Math.floor(c.start),
    end: Math.ceil(c.end),
    text: c.text.replace(/\s+/g, " ").trim(),
  }));
}

// ---------- 檢索 ----------
const cos = (a, b) => {
  let d = 0,
    x = 0,
    y = 0;
  for (let i = 0; i < a.length; i++) {
    d += a[i] * b[i];
    x += a[i] ** 2;
    y += b[i] ** 2;
  }
  return d / (Math.sqrt(x * y) || 1);
};
function tokens(s) {
  s = s.toLowerCase();
  const t = s.match(/[a-z0-9]+/g) || [];
  for (const run of s.match(/[\u4e00-\u9fff]+/g) || [])
    for (let i = 0; i < run.length - 1; i++) t.push(run.slice(i, i + 2));
  return t;
}
export async function search(v, q, k = 5, cache = {}) {
  if (q.length > 2000) invalid("搜尋內容限兩千字");
  if (!q.trim()) invalid("請輸入搜尋內容");
  let scored;
  if (KEY && v.segments[0]?.embedding) {
    try {
      const [qe] = await (cache.embedding ??= embedTexts(
        [q],
        "RETRIEVAL_QUERY",
      ));
      scored = db.nearest
        ? await db.nearest(v, qe, k)
        : v.segments.map((s) => ({ s, score: cos(qe, s.embedding) }));
    } catch (e) {
      console.warn("語意索引暫時無法使用");
    }
  }
  if (!scored) {
    if (/^[一-鿿]$/.test(q.trim()))
      scored = v.segments.map((s) => ({
        s,
        score: Number(s.text.includes(q.trim())),
      }));
    else {
      const qt = new Set(tokens(q));
      scored = v.segments.map((s) => {
        const st = tokens(s.text);
        return {
          s,
          score: st.filter((t) => qt.has(t)).length / Math.sqrt(st.length + 1),
        };
      });
    }
  }
  return scored
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
    .map(({ s, score }) => ({
      id: s.id,
      start: s.start,
      end: s.end,
      text: s.text,
      score: +score.toFixed(4),
    }));
}

// ---------- API ----------
if (db.transaction) {
  async function courseQuery(req, res) {
    const cid = req.params.id;
    await access(db, req.user, cid);
    const q = String(
      req.method === "GET" ? (req.query.q ?? "") : (req.body?.question ?? ""),
    ).trim();
    if (!q || q.length > 2000) invalid("請輸入 1 至 2000 字");
    const cache = {},
      matches = [];
    for (const video of await videoList(db, cid)) {
      const v = await db.get(video.id);
      const results = await search(v, q, 5, cache);
      matches.push(
        ...results.map((r) => ({ ...r, title: v.title, video: v.id })),
      );
    }
    const sources = matches.sort((a, b) => b.score - a.score).slice(0, 5);
    await access(db, req.user, cid);
    if (req.method === "GET") return res.json({ results: sources });
    await record(db, req, cid, q, sources, KEY && embedTexts);
    return answerQuestion(res, q, sources, () => access(db, req.user, cid));
  }
  app.get("/api/courses/:id/search", auth(), courseQuery);
  app.post("/api/courses/:id/ask", auth(), courseQuery);
  courses(app, db, auth);
  line(app, db, auth, courseQuery);
  showcase(app, db, auth, { model: GEN_MODEL, embed: EMBED_MODEL, generate });
  insights(app, db, auth, generate);
  scripts(app, db, auth, generate);
  reels(app, db, auth, generate);
  shorts(app, db, auth, bigJSON);
  app.use(
    "/api/media/:course/uploads",
    rateLimit({
      windowMs: 60000,
      limit: 180,
      message: { error: "上傳過於頻繁" },
    }),
  );
  media(
    app,
    db,
    auth,
    async (segments) => {
      if (KEY)
        try {
          (
            await embedTexts(
              segments.map((s) => s.text),
              "RETRIEVAL_DOCUMENT",
            )
          ).forEach((e, i) => (segments[i].embedding = e));
        } catch {
          console.warn("改用關鍵字");
        }
    },
    bigJSON,
  );
}
app.get("/api/videos", auth(), async (req, res) =>
  res.json(await allowedVideos(db, req)),
);
app.get("/api/videos/:id/sample", auth(), async (req, res) => {
  await scopeVideos(db, req);
  const file = app.locals.samples?.get(req.params.id);
  if (!file) return res.status(404).end();
  res.sendFile(file, { cacheControl: false });
});
app.get("/api/videos/:id", auth(), async (req, res) => {
  await scopeVideos(db, req);
  const v = /^[\w-]{11}$/.test(req.params.id) && (await db.get(req.params.id));
  if (!v) return res.status(404).json({ error: "找不到影片" });
  res.json({
    id: v.id,
    title: v.title,
    uploaded: !!v.uploaded,
    sample: Boolean(app.locals.samples?.has(v.id)),
    description: v.description || "",
    segments: v.segments.map(({ embedding, ...s }) => s),
  });
});
app.post("/api/videos", auth("admin", "teacher"), async (req, res) => {
  if (
    typeof req.body?.url !== "string" ||
    typeof (req.body.transcript ?? "") !== "string"
  )
    invalid("影片資料格式錯誤");
  const cid = await scopeVideos(db, req, true);
  const input = req.body.url.trim();
  if (
    !/^[\w-]{11}$/.test(input) &&
    !/^https?:\/\/(?:(?:www|m|music)\.)?(?:youtube\.com|youtu\.be)\//i.test(
      input,
    )
  )
    invalid("請提供 YouTube 影片網址或代碼");
  const id = extractId(input);
  if (!id) return res.status(400).json({ error: "YouTube 連結格式不對" });
  if (await db.get(id)) return res.status(409).json({ error: "影片已存在" });
  let caps;
  if (req.body.transcript?.trim())
    caps = req.body.transcript.includes("-->")
      ? subtitles(req.body.transcript)
      : parseManual(req.body.transcript);
  else caps = await fetchCaptions(id, req.body.language).catch(() => null);
  if (!caps?.length)
    return res
      .status(422)
      .json({ error: "抓不到字幕，請在「手動字幕」欄貼上 mm:ss 開頭的逐字稿" });
  let title = id;
  try {
    title =
      (
        await (
          await fetch(
            `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`,
            { signal: AbortSignal.timeout(5000) },
          )
        ).json()
      ).title || id;
  } catch {}
  const segments = !req.body.transcript?.trim()
    ? caps.map((v, id) => ({
        id,
        start: v.start,
        end: v.start + v.dur,
        text: v.text,
      }))
    : req.body.transcript.includes("-->")
      ? caps
      : chunk(caps);
  let embedded = false;
  if (KEY) {
    try {
      (
        await embedTexts(
          segments.map((s) => s.text),
          "RETRIEVAL_DOCUMENT",
        )
      ).forEach((e, i) => (segments[i].embedding = e));
      embedded = true;
    } catch (e) {
      console.warn("語意索引暫時無法使用");
    }
  }
  await db.put(
    { [id]: { id, title, segments } },
    cid
      ? (c) => attachVideo(c, req.user, cid, id, req.body.chapter)
      : (c) =>
          c.query("INSERT INTO ff_audit(actor,action) VALUES ($1,$2)", [
            req.user.id,
            "匯入未分配影片 " + id,
          ]),
  );
  res.json({ id, title, segments: segments.length, semantic: embedded });
});
app.get("/api/videos/:id/search", auth(), async (req, res) => {
  await scopeVideos(db, req);
  const v = /^[\w-]{11}$/.test(req.params.id) && (await db.get(req.params.id));
  if (!v) return res.status(404).json({ error: "找不到影片" });
  res.json({ results: await search(v, String(req.query.q || ""), 5) });
});
app.post("/api/videos/:id/ask", auth(), async (req, res) => {
  await scopeVideos(db, req);
  const v = /^[\w-]{11}$/.test(req.params.id) && (await db.get(req.params.id));
  const q = String(req.body?.question || "").trim();
  if (!v) return res.status(404).json({ error: "找不到影片" });
  if (!q) return res.status(400).json({ error: "請輸入問題" });
  const sources = (await search(v, q, 5)).map((r) => ({
    ...r,
    video: v.id,
    title: v.title,
  }));
  await record(db, req, req.query.course, q, sources, KEY && embedTexts);
  return answerQuestion(res, q, sources, () => scopeVideos(db, req));
});
async function answerQuestion(res, q, sources, recheck) {
  if (!sources.length) return res.json({ answer: "找不到相關片段", sources });
  let generated = false;
  let answer = "以下是與問題相關的教材原文。";
  if (KEY) {
    try {
      const ctx = sources
        .map(
          (s) =>
            `${s.title} [${Math.floor(s.start / 60)}:${String(Math.floor(s.start % 60)).padStart(2, "0")}] ${s.text}`,
        )
        .join("\n");
      const prompt = `你是教學影片助理。只根據下列影片片段回答，並在引用處標註時間，例如 [03:25]。片段中沒有答案就直說找不到。請用臺灣繁體中文回答。\n\n${ctx}\n\n問題：${q}`;
      const d = await gpost(`models/${GEN_MODEL}:generateContent`, {
        contents: [{ parts: [{ text: prompt }] }],
      });
      answer =
        d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") ||
        "沒有產生回答。";
      generated = Boolean(
        d.candidates?.[0]?.content?.parts?.some((p) => p.text),
      );
    } catch (e) {
      answer = "AI 回答暫時失敗，請參考下方片段。";
    }
  }
  await recheck();
  res.json({ answer, sources, generated });
}

app.use((req, res, next) => {
  if (
    req.method === "GET" &&
    !req.path.startsWith("/api/") &&
    req.accepts("html")
  )
    return res.status(404).sendFile("404.html", { root: "public" });
  next();
});
app.use((req, res) => res.status(404).json({ error: "找不到資源" }));
app.use((err, req, res, next) => {
  const status = [400, 401, 403, 409, 413, 503].includes(err.status)
    ? err.status
    : 500;
  const messages = {
    400: "請求格式錯誤",
    409: "影片內容衝突",
    413: "資料超過大小限制",
    500: "系統暫時無法使用",
  };
  res.status(status).json({ error: err.publicMessage || messages[status] });
});
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  app.listen(PORT, () => console.log("服務已啟動，連接埠", PORT));
}
async function generate(prompt) {
  if (!KEY || !(await enabled(db, "ai"))) return null;
  const r = await gpost("models/" + GEN_MODEL + ":generateContent", {
    contents: [{ parts: [{ text: prompt }] }],
  });
  return r.candidates?.[0]?.content?.parts?.[0]?.text || null;
}
