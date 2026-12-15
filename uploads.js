import { staff, requireOK, subtitles } from "./media.js";
import { attachVideo } from "./courses.js";
import { randomUUID, randomBytes } from "node:crypto";
import { mkdtemp, appendFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const unit = 4194304;
const read = async (db, id, i) =>
  (
    await db.query("SELECT bytes FROM ff_parts WHERE upload=$1 AND part=$2", [
      id,
      i,
    ])
  ).rows[0]?.bytes;
export async function serveParts(req, res, db) {
  const u = (
    await db.query("SELECT id,size,mime FROM ff_uploads WHERE video=$1", [
      req.params.id,
    ])
  ).rows[0];
  if (!u) return false;
  const range = req.range(u.size);
  res.type(u.mime).set("Accept-Ranges", "bytes");
  if (range && (!range[0] || range.type !== "bytes"))
    return res
      .status(416)
      .set("Content-Range", "bytes */" + u.size)
      .end();
  const { start, end } = range?.[0] || { start: 0, end: u.size - 1 };
  if (range)
    res.status(206).set("Content-Range", `bytes ${start}-${end}/${u.size}`);
  res.set("Content-Length", String(end - start + 1));
  if (req.method !== "HEAD")
    for (
      let i = Math.floor(start / unit);
      i <= Math.floor(end / unit) && !res.destroyed;
      i++
    ) {
      const b = await read(db, u.id, i);
      if (
        !res.write(
          b.subarray(Math.max(0, start - i * unit), end - i * unit + 1),
        )
      )
        await new Promise((done) => {
          const ready = () => {
            res.off("drain", ready);
            res.off("close", ready);
            done();
          };
          res.once("drain", ready);
          res.once("close", ready);
        });
    }
  res.end();
  return true;
}
export function uploads(app, db, auth, index, parser) {
  const root = "/api/media/:course/uploads",
    guard = auth("teacher", "admin");
  app.post(root, guard, parser, async (req, res) => {
    const course = await staff(db, req),
      { title, size } = req.body;
    requireOK(
      Number.isInteger(size) &&
        size > 0 &&
        size <= 512 * 1024 ** 2 &&
        typeof title === "string" &&
        title.trim() &&
        title.length <= 149,
    );
    const id = randomUUID();
    await db.query(
      "DELETE FROM ff_uploads WHERE video IS NULL AND created<now()-interval '24 hours' AND owner_id=$1",
      [req.user.id],
    );
    const inserted = await db.query(
      "INSERT INTO ff_uploads(id,owner_id,course,title,size) SELECT $1,$2,$3,$4,$5 WHERE (SELECT count(*) FROM ff_uploads WHERE owner_id=$2 AND video IS NULL)<10 RETURNING id",
      [id, req.user.id, course, title, size],
    );
    requireOK(inserted.rows.length, "未完成上傳過多，請於隔日重試");
    res.json({ id, unit });
  });
  app.post(root + "/:upload", guard, parser, async (req, res) => {
    const course = await staff(db, req),
      id = req.params.upload;
    const u = (
      await db.query(
        "SELECT * FROM ff_uploads WHERE id=$1 AND course=$2 AND owner_id=$3",
        [id, course, req.user.id],
      )
    ).rows[0];
    requireOK(u, "上傳不存在", 403);
    if (u.video) return res.json({ id: u.video });
    const { part, file, caption } = req.body,
      n = Math.ceil(u.size / unit);
    if (part !== undefined) {
      requireOK(
        Number.isInteger(part) &&
          part >= 0 &&
          part < n &&
          typeof file === "string" &&
          file.length <= 5592408,
      );
      const bytes = Buffer.from(file, "base64");
      requireOK(
        bytes.length === Math.min(unit, u.size - part * unit),
        "分段大小錯誤",
      );
      const saved = await db.query(
        "INSERT INTO ff_parts VALUES($1,$2,$3) ON CONFLICT(upload,part) DO UPDATE SET part=excluded.part WHERE ff_parts.bytes=excluded.bytes RETURNING part",
        [id, part, bytes],
      );
      requireOK(saved.rows.length, "分段內容衝突", 409);
      return res.json({ part });
    }
    const segments = subtitles(caption);
    const dir = await mkdtemp(join(tmpdir(), "ff-check-")),
      path = join(dir, "video");
    let mime;
    try {
      for (let i = 0; i < n; i++) {
        const b = await read(db, id, i);
        requireOK(b, "尚缺分段 " + (i + 1), 409);
        if (!i) requireOK(b.length >= 8, "影片過短");
        if (!i)
          mime =
            b.readUInt32BE(0) === 0x1a45dfa3
              ? "video/webm"
              : b.toString("ascii", 4, 8) === "ftyp"
                ? "video/mp4"
                : null;
        requireOK(mime, "格式錯誤");
        await appendFile(path, b);
      }
      const { stdout } = await promisify(execFile)(
        "ffprobe",
        [
          "-v",
          "error",
          "-protocol_whitelist",
          "file",
          "-f",
          mime === "video/mp4" ? "mov" : "matroska",
          "-select_streams",
          "v:0",
          "-show_entries",
          "stream=width,height,codec_name",
          "-of",
          "json",
          path,
        ],
        { timeout: 20000 },
      ).catch(() => ({ stdout: "{}" }));
      const v = JSON.parse(stdout).streams?.[0];
      requireOK(
        v?.width > 0 &&
          v.height > 0 &&
          v.width * v.height <= 8294400 &&
          ["vp8", "vp9", "av1", "h264"].includes(v.codec_name),
        "影片驗證失敗",
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    await index(segments);
    const video = randomBytes(8).toString("base64url");
    await db.put(
      { [video]: { id: video, title: u.title, uploaded: true, segments } },
      async (c) => {
        await attachVideo(c, req.user, course, video);
        requireOK(
          (
            await c.query(
              "UPDATE ff_uploads SET video=$1,mime=$2 WHERE id=$3 AND video IS NULL RETURNING id",
              [video, mime, id],
            )
          ).rows.length,
          "已完成上傳",
          409,
        );
      },
    );
    res.json({ id: video });
  });
}
