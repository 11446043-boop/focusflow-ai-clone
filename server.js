import express from "express";
import jwt from "jsonwebtoken";
import fs from "fs";
import { YoutubeTranscript } from "youtube-transcript";

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use(express.static("public"));

const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const KEY = process.env.GEMINI_API_KEY;
const EMBED_MODEL = process.env.EMBED_MODEL || "gemini-embedding-001";
const GEN_MODEL = process.env.GEN_MODEL || "gemini-2.5-flash";
const DEMO_ON = process.env.DEMO_LOGIN === "true";
const DB_FILE = "data/videos.json";
const GL = "https://generativelanguage.googleapis.com/v1beta";

let db = {};
try { db = JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch {}
const save = () => { fs.mkdirSync("data", { recursive: true }); fs.writeFileSync(DB_FILE, JSON.stringify(db)); };

// ---------- Demo 登入（仅 Demo 假帐号，无密码） ----------
const DEMO_USERS = {
  admin: { name: "超级管理员", role: "admin" },
  teacher: { name: "王老师", role: "teacher" },
  student: { name: "小明同学", role: "student" },
};
app.get("/api/demo-users", (req, res) => res.json({ enabled: DEMO_ON, users: DEMO_USERS }));
app.post("/api/demo-login", (req, res) => {
  if (!DEMO_ON) return res.status(403).json({ error: "Demo 登入未开启" });
  const u = DEMO_USERS[req.body?.role];
  if (!u) return res.status(400).json({ error: "角色不存在" });
  const token = jwt.sign(u, SECRET, { expiresIn: "12h" });
  res.json({ token, user: u });
});
const auth = (...roles) => (req, res, next) => {
  try {
    const t = (req.headers.authorization || "").replace("Bearer ", "");
    req.user = jwt.verify(t, SECRET);
    if (roles.length && !roles.includes(req.user.role)) return res.status(403).json({ error: "权限不足" });
    next();
  } catch { res.status(401).json({ error: "请先登入" }); }
};

// ---------- Gemini ----------
async function gpost(path, body) {
  const r = await fetch(`${GL}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": KEY },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 200)}`);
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
    out.push(...d.embeddings.map((e) => e.values));
  }
  return out;
}

// ---------- 字幕、切片 ----------
const extractId = (s) => (s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/) || s.match(/^([\w-]{11})$/) || [])[1];

async function fetchCaptions(id) {
  const raw = await YoutubeTranscript.fetchTranscript(id);
  const durs = raw.map((r) => r.duration).sort((a, b) => a - b);
  const ms = (durs[Math.floor(durs.length / 2)] || 0) > 100; // 判断单位是毫秒还是秒
  const k = ms ? 1000 : 1;
  return raw.map((r) => ({ start: r.offset / k, dur: r.duration / k, text: r.text.replace(/&amp;#39;|&#39;/g, "'").replace(/&amp;/g, "&") }));
}
function parseManual(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(/^\[?(?:(\d+):)?(\d{1,2}):(\d{2})\]?\s+(.+)$/);
    if (m) rows.push({ start: (+m[1] || 0) * 3600 + +m[2] * 60 + +m[3], text: m[4] });
  }
  return rows.map((r, i) => ({ ...r, dur: rows[i + 1] ? rows[i + 1].start - r.start : 5 }));
}
function chunk(caps, win = 30) {
  const out = [];
  let cur = null;
  for (const c of caps) {
    if (!cur || c.start - cur.start >= win) {
      if (cur) out.push(cur);
      cur = { start: c.start, end: c.start + c.dur, text: c.text };
    } else { cur.end = c.start + c.dur; cur.text += " " + c.text; }
  }
  if (cur) out.push(cur);
  return out.map((c, i) => ({ id: i, start: Math.floor(c.start), end: Math.ceil(c.end), text: c.text.replace(/\s+/g, " ").trim() }));
}

// ---------- 检索 ----------
const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] ** 2; y += b[i] ** 2; } return d / (Math.sqrt(x * y) || 1); };
function tokens(s) {
  s = s.toLowerCase();
  const t = s.match(/[a-z0-9]+/g) || [];
  for (const run of s.match(/[\u4e00-\u9fff]+/g) || []) for (let i = 0; i < run.length - 1; i++) t.push(run.slice(i, i + 2));
  return t;
}
async function search(v, q, k = 5) {
  let scored;
  if (KEY && v.segments[0]?.embedding) {
    try {
      const [qe] = await embedTexts([q], "RETRIEVAL_QUERY");
      scored = v.segments.map((s) => ({ s, score: cos(qe, s.embedding) }));
    } catch (e) { console.error(e.message); }
  }
  if (!scored) {
    const qt = new Set(tokens(q));
    scored = v.segments.map((s) => { const st = tokens(s.text); return { s, score: st.filter((t) => qt.has(t)).length / Math.sqrt(st.length + 1) }; });
  }
  return scored.sort((a, b) => b.score - a.score).slice(0, k)
    .map(({ s, score }) => ({ id: s.id, start: s.start, end: s.end, text: s.text, score: +score.toFixed(4) }));
}

// ---------- API ----------
app.get("/api/videos", auth(), (req, res) => res.json(Object.values(db).map((v) => ({ id: v.id, title: v.title, segments: v.segments.length }))));
app.get("/api/videos/:id", auth(), (req, res) => {
  const v = db[req.params.id];
  if (!v) return res.status(404).json({ error: "找不到影片" });
  res.json({ id: v.id, title: v.title, segments: v.segments.map(({ embedding, ...s }) => s) });
});
app.post("/api/videos", auth("admin", "teacher"), async (req, res) => {
  try {
    const id = extractId(req.body?.url || "");
    if (!id) return res.status(400).json({ error: "YouTube 连结格式不对" });
    let caps;
    if (req.body.transcript?.trim()) caps = parseManual(req.body.transcript);
    else caps = await fetchCaptions(id).catch(() => null);
    if (!caps?.length) return res.status(422).json({ error: "抓不到字幕，请在「手动字幕」栏贴上 mm:ss 开头的逐字稿" });
    let title = id;
    try { title = (await (await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${id}&format=json`)).json()).title || id; } catch {}
    const segments = chunk(caps);
    let embedded = false;
    if (KEY) {
      try { (await embedTexts(segments.map((s) => s.text), "RETRIEVAL_DOCUMENT")).forEach((e, i) => (segments[i].embedding = e)); embedded = true; }
      catch (e) { console.error(e.message); }
    }
    db[id] = { id, title, segments };
    save();
    res.json({ id, title, segments: segments.length, semantic: embedded });
  } catch (e) { res.status(500).json({ error: e.message }); }
});
app.get("/api/videos/:id/search", auth(), async (req, res) => {
  const v = db[req.params.id];
  if (!v) return res.status(404).json({ error: "找不到影片" });
  res.json({ results: await search(v, String(req.query.q || ""), 5) });
});
app.post("/api/videos/:id/ask", auth(), async (req, res) => {
  const v = db[req.params.id];
  const q = String(req.body?.question || "").trim();
  if (!v) return res.status(404).json({ error: "找不到影片" });
  if (!q) return res.status(400).json({ error: "请输入问题" });
  const sources = await search(v, q, 5);
  let answer = "（未设定 GEMINI_API_KEY，以下仅显示最相关的影片片段。）";
  if (KEY) {
    try {
      const ctx = sources.map((s) => `[${Math.floor(s.start / 60)}:${String(s.start % 60).padStart(2, "0")}] ${s.text}`).join("\n");
      const prompt = `你是教学影片助理。只根据下列影片片段回答，并在引用处标注时间，例如 [03:25]。片段中没有答案就直说找不到。请用与问题相同的语言回答。\n\n${ctx}\n\n问题：${q}`;
      const d = await gpost(`models/${GEN_MODEL}:generateContent`, { contents: [{ parts: [{ text: prompt }] }] });
      answer = d.candidates?.[0]?.content?.parts?.map((p) => p.text).join("") || "没有产生回答。";
    } catch (e) { answer = "AI 回答暂时失败：" + e.message; }
  }
  res.json({ answer, sources });
});

app.listen(PORT, () => console.log(`http://localhost:${PORT}`));
