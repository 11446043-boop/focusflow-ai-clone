import { requireOK } from "./media.js";
import { scopeVideos } from "./courses.js";
export async function enabled(db, key) {
  if (!db.transaction) return true;
  return (
    await db.query("SELECT enabled FROM ff_preferences WHERE key=$1", [key])
  ).rows[0]?.enabled;
}
export function showcase(app, db, auth, { model, embed, generate }) {
  app.get("/api/admin/services", auth("admin"), async (req, res) => {
    const { GEMINI_API_KEY, LINE_TOKEN, LINE_SECRET, APP_URL } = process.env;
    res.json({
      model,
      embed,
      ai: !!GEMINI_API_KEY?.trim(),
      line: !!(LINE_TOKEN && LINE_SECRET && APP_URL?.startsWith("https://")),
      url: APP_URL?.startsWith("https://")
        ? new URL(APP_URL).origin + "/line/webhook"
        : "尚未設定 HTTPS 網址",
      preferences: Object.fromEntries(
        (await db.query("SELECT * FROM ff_preferences")).rows.map((r) => [
          r.key,
          r.enabled,
        ]),
      ),
    });
  });
  app.post("/api/admin/services", auth("admin"), async (req, res) => {
    const { key, value } = req.body;
    requireOK(["ai", "line"].includes(key));
    if (value === "check") {
      requireOK(await enabled(db, key), "服務已停用");
      if (key === "ai")
        requireOK(
          await generate("請簡短回覆「已連線」"),
          "尚未設定 Gemini",
          503,
        );
      else {
        requireOK(process.env.LINE_TOKEN, "尚未設定 LINE", 503);
        const r = await fetch("https://api.line.me/v2/bot/info", {
          headers: { Authorization: "Bearer " + process.env.LINE_TOKEN },
          signal: AbortSignal.timeout(8000),
        });
        requireOK(r.ok, "LINE 權杖驗證失敗", 503);
      }
    } else {
      requireOK(typeof value === "boolean");
      await db.transaction(async (c) => {
        await c.query("UPDATE ff_preferences SET enabled=$2 WHERE key=$1", [
          key,
          value,
        ]);
        await c.query("INSERT INTO ff_audit(actor,action) VALUES($1,$2)", [
          req.user.id,
          (value ? "開啟" : "停用") + key,
        ]);
      });
    }
    res.json({ ok: true });
  });
  app.get("/api/link", auth("student"), async (req, res) =>
    res.json({
      bound: !!(
        await db.query(
          "SELECT 1 FROM ff_line WHERE uid=$1 AND identity_hash IS NOT NULL",
          [req.user.id],
        )
      ).rows.length,
    }),
  );
  app.get("/api/learning", auth("student"), async (req, res) => {
    res.json(
      (
        await db.query(
          `SELECT l.course,l.video,l.position,l.duration,l.updated,cardinality(l.watched) AS seconds,c.name,v.payload->>'title' AS title FROM ff_learning l JOIN ff_courses c ON c.id=l.course JOIN ff_enrollments e ON e.course=c.id AND e.student=l.student JOIN ff_videos v ON v.id=l.video WHERE l.student=$1 AND e.status='active' AND c.published AND NOT c.archived ORDER BY l.updated DESC LIMIT 100`,
          [req.user.id],
        )
      ).rows,
    );
  });
  app.post("/api/learning/:id", auth("student"), async (req, res) => {
    const course = await scopeVideos(db, req);
    const { position, duration, seconds } = req.body;
    requireOK(
      Number.isFinite(duration) &&
        duration > 0 &&
        duration <= 86400 &&
        Number.isFinite(position) &&
        position >= 0 &&
        position <= duration &&
        Array.isArray(seconds) &&
        seconds.length > 0 &&
        seconds.length <= 30 &&
        seconds.every((n) => Number.isInteger(n) && n >= 0 && n < duration),
    );
    await db.query(
      `INSERT INTO ff_learning(student,course,video,position,duration,watched) VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(student,course,video) DO UPDATE SET updated=now(),position=excluded.position,duration=excluded.duration,watched=ARRAY(SELECT DISTINCT x FROM unnest(ff_learning.watched||excluded.watched) AS x)`,
      [
        req.user.id,
        course,
        req.params.id,
        position,
        duration,
        [...new Set(seconds)],
      ],
    );
    res.json({ ok: true });
  });
}
