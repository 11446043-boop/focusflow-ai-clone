import { uploads, serveParts } from "./uploads.js";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { attachVideo, access, scopeVideos } from "./courses.js";
export function requireOK(ok, msg = "請檢查輸入資料", status = 400) {
  if (!ok) throw Object.assign(Error(msg), { status, publicMessage: msg });
}
export function subtitles(raw) {
  requireOK(typeof raw === "string" && raw.length <= 250000);
  const cues = [];
  for (const block of raw
    .trim()
    .replace(/\r/g, "")
    .split(/\n[ \t]*\n+/)) {
    const lines = block.split("\n");
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
    if (!lines[0].includes("-->")) lines.shift();
    const parts = lines
      .shift()
      ?.trim()
      .split(/\s+-->\s+/);
    const time = (s) => {
      const m = s?.match(
        /^(?:(\d{1,3}):)?([0-5]\d):([0-5]\d)[.,](\d{3})(?:\s.*)?$/,
      );
      requireOK(m, "字幕時間格式錯誤");
      return (+m[1] || 0) * 3600 + m[2] * 60 + Number(m[3]) + m[4] / 1000;
    };
    const start = time(parts?.[0]),
      end = time(parts?.[1]),
      text = lines
        .join(" ")
        .replace(/<[^>]*>/g, "")
        .trim();
    requireOK(
      text && end > start && start >= (cues.at(-1)?.start || 0),
      "字幕空白或時間順序錯誤",
    );
    cues.push({ id: cues.length, start, end, text });
  }
  requireOK(cues.length && cues.length <= 2000, "請提供 1 至 2000 段字幕");
  return cues;
}
export async function decodeMovie(raw, portrait = false) {
  requireOK(typeof raw === "string");
  const bytes = Buffer.from(raw, "base64");
  const webm = bytes.subarray(0, 4).toString("hex") === "1a45dfa3";
  requireOK(
    bytes.length <= 16 * 1024 * 1024 &&
      (webm || bytes.toString("ascii", 4, 8) === "ftyp"),
    "請上傳 16 MB 內的 MP4 或 WebM",
  );
  const meta = await new Promise((resolve) => {
    const child = spawn(
      "ffprobe",
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "pipe",
        "-f",
        webm ? "matroska" : "mov",
        "-select_streams",
        "v:0",
        "-show_entries",
        "stream=width,height,codec_name",
        "-of",
        "json",
        "pipe:0",
      ],
      { timeout: 8000, stdio: ["pipe", "pipe", "ignore"] },
    );
    let out = "";
    child.stdout.on("data", (b) => (out += b));
    child.on("error", () => resolve(null));
    child.stdin.on("error", () => {});
    child.stdin.end(bytes);
    child.on("close", (code) => {
      try {
        resolve(!code && JSON.parse(out).streams[0]);
      } catch {
        resolve(null);
      }
    });
  });
  requireOK(
    meta?.width > 0 &&
      meta.height > 0 &&
      meta.width * meta.height <= 8294400 &&
      ["vp8", "vp9", "h264", "av1"].includes(meta.codec_name),
    "無法驗證影片，請檢查編碼及伺服器 ffprobe",
  );
  requireOK(
    !portrait || meta.width * 16 === meta.height * 9,
    "短影音需為 9:16",
  );
  return [bytes, webm ? "video/webm" : "video/mp4"];
}
export function stream(req, res, row) {
  requireOK(row, "找不到影片", 403);
  const { bytes, mime } = row;
  res.set("Accept-Ranges", "bytes").type(mime);
  const range = req.range(bytes.length);
  if (!range) return res.send(bytes);
  if (!range[0] || range.type !== "bytes") return res.status(416).end();
  const { start, end } = range[0];
  res
    .status(206)
    .set("Content-Range", `bytes ${start}-${end}/${bytes.length}`)
    .send(bytes.subarray(start, end + 1));
}
export async function staff(db, req) {
  const course = await access(db, req.user, req.params.course);
  requireOK(
    req.user.role !== "student" && !course.archived,
    "沒有管理權限",
    403,
  );
  return course.id;
}
export function media(app, db, auth, index, parser) {
  uploads(app, db, auth, index, parser);
  app.post(
    "/api/media/:course",
    auth("teacher", "admin"),
    parser,
    async (req, res) => {
      const course = await staff(db, req),
        { title, caption, file, chapter } = req.body;
      requireOK(
        typeof title === "string" && title.trim() && title.length < 150,
      );
      const segments = subtitles(caption),
        movie = await decodeMovie(file);
      await index(segments);
      const id = randomBytes(8).toString("base64url");
      await db.put(
        { [id]: { id, title, uploaded: true, segments } },
        async (c) => {
          await attachVideo(c, req.user, course, id, chapter);
          await c.query("INSERT INTO ff_media VALUES($1,$2,$3)", [
            id,
            ...movie,
          ]);
        },
      );
      res.json({ id });
    },
  );
  app.post(
    "/api/subtitles/:course/:id",
    auth("teacher", "admin"),
    async (req, res) => {
      const course = await staff(db, req),
        id = req.params.id;
      const linked = async (c) => {
        const r = await c.query(
          "SELECT course FROM ff_course_videos WHERE video=$1",
          [id],
        );
        requireOK(
          r.rows.length === 1 && r.rows[0].course === course,
          "只能更新單一課程專用影片",
          403,
        );
      };
      await linked(db);
      const segments = subtitles(req.body.caption);
      await index(segments);
      await db.transaction(async (c) => {
        requireOK(!(await access(c, req.user, course, true)).archived);
        const v = (
          await c.query(
            "SELECT payload FROM ff_videos WHERE id=$1 FOR UPDATE",
            [id],
          )
        ).rows[0].payload;
        await linked(c);
        await c.query(
          "INSERT INTO ff_subtitle_history(video,payload,actor) VALUES($1,$2,$3)",
          [id, JSON.stringify(v), req.user.id],
        );
        await c.query("UPDATE ff_videos SET payload=$1 WHERE id=$2", [
          JSON.stringify({ ...v, segments }),
          id,
        ]);
        await c.query("DELETE FROM ff_segments WHERE video_id=$1", [id]);
        await c.query(
          "INSERT INTO ff_segments SELECT id,(n-1)::integer,(s->>'embedding')::vector FROM ff_videos,json_array_elements(payload->'segments') WITH ORDINALITY AS a(s,n) WHERE id=$1",
          [id],
        );
        await c.query(
          "INSERT INTO ff_course_log(course,actor,action) VALUES($1,$2,$3)",
          [course, req.user.id, "匯入字幕 " + id],
        );
      });
      res.json({ ok: true });
    },
  );
  app.get("/api/media/:id", auth(), async (req, res) => {
    await scopeVideos(db, req);
    if (await serveParts(req, res, db)) return;
    stream(
      req,
      res,
      (
        await db.query("SELECT bytes,mime FROM ff_media WHERE video=$1", [
          req.params.id,
        ])
      ).rows[0],
    );
  });
}
