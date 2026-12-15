import { enabled } from "./showcase.js";
import { normalizeCover } from "./covers.js";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { rateLimit } from "express-rate-limit";

const rows = async (db, sql, args = []) => (await db.query(sql, args)).rows;
const one = async (...args) => (await rows(...args))[0];
function fail(message = "沒有課程權限", status = 403) {
  throw Object.assign(Error(message), { status, publicMessage: message });
}
const bad = (m) => fail(m, 400);
const conflict = (m) => fail(m, 409);
function text(v, n = 100, required = true) {
  if (
    typeof v !== "string" ||
    v.includes("\0") ||
    v.trim().length > n ||
    (required && !v.trim())
  )
    bad("請檢查必填欄位及字數限制");
  return v.trim();
}
function uuid(v) {
  if (
    typeof v !== "string" ||
    !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v)
  )
    bad("識別碼格式錯誤");
  return v;
}
function number(v, max) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > max) bad("數值超出範圍");
  return n;
}
const hash = (s) => createHash("sha256").update(s).digest("hex");
const audit = (db, c, u, a) =>
  db.query("INSERT INTO ff_course_log(course,actor,action) VALUES($1,$2,$3)", [
    c,
    u.id,
    a,
  ]);
const base = `SELECT c.*,t.teacher,u.name AS instructor,
 (SELECT count(*)::int FROM ff_enrollments e WHERE e.course=c.id AND e.status='active') AS students,
 (SELECT count(*)::int FROM ff_course_videos v WHERE v.course=c.id) AS videos
 FROM ff_courses c JOIN ff_course_teachers t ON t.course=c.id JOIN ff_users u ON t.teacher=u.id`;
const policy = `($1='admin' OR ($1='teacher' AND t.teacher=$2)
 OR ($1='student' AND c.published AND NOT c.archived AND EXISTS
 (SELECT 1 FROM ff_enrollments e WHERE e.course=c.id AND e.student=$2 AND e.status='active')))`;
export async function access(db, user, id, lock = false) {
  const row = await one(
    db,
    base +
      " WHERE " +
      policy +
      " AND c.id=$3" +
      (lock ? " FOR UPDATE OF c" : ""),
    [user.role, user.id, uuid(id)],
  );
  if (!row) fail();
  return row;
}
export async function videoList(db, course) {
  return rows(
    db,
    `SELECT v.id,v.payload->>'title' AS title,json_array_length(v.payload->'segments') AS segments,cv.chapter
 FROM ff_course_videos cv JOIN ff_videos v ON v.id=cv.video WHERE cv.course=$1 ORDER BY title`,
    [course],
  );
}
export async function scopeVideos(db, req, write = false) {
  if (!db.transaction) return;
  const course = req.query.course;
  if (course === undefined) {
    if (req.user.role === "admin") return;
    if (write) bad("請指定教材所屬課程");
    fail();
  }
  const c = await access(db, req.user, course);
  if (write && c.archived) conflict("請先恢復課程");
  if (
    req.params.id &&
    !(await one(
      db,
      "SELECT 1 FROM ff_course_videos WHERE course=$1 AND video=$2",
      [course, req.params.id],
    ))
  )
    fail();
  return course;
}
export async function attachVideo(db, user, id, video, chapter) {
  const course = await access(db, user, id, true);
  if (user.role === "student" || course.archived) fail();
  if (
    chapter &&
    !(await one(
      db,
      "SELECT 1 FROM ff_chapters WHERE course=$1 AND id=$2 AND NOT hidden",
      [id, uuid(chapter)],
    ))
  )
    bad("找不到指定章節");
  await db.query(
    "INSERT INTO ff_course_videos(course,video,chapter) VALUES ($1,$2,$3) ON CONFLICT(course,video) DO UPDATE SET chapter=excluded.chapter",
    [id, video, chapter || null],
  );
  await audit(db, id, user, "指派影片 " + video);
}
export async function allowedVideos(db, req) {
  const cid = await scopeVideos(db, req);
  return cid ? videoList(db, cid) : db.list();
}
const roster = (db, id) =>
  rows(
    db,
    `SELECT u.id,u.name,u.code,e.status FROM ff_enrollments e JOIN ff_users u ON u.id=e.student
 WHERE course=$1 AND status IN ('active','pending') ORDER BY status DESC,code`,
    [id],
  );
function quote(v) {
  let value = String(v);
  if (/^[\s]*[=+\-@]/.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}
async function preview(db, id, b) {
  const raw = b.csv;
  if (
    typeof raw !== "string" ||
    Buffer.byteLength(raw) > 65536 ||
    raw.includes("\0") ||
    !/^.+\.csv$/i.test(b.filename) ||
    !["text/csv", "application/vnd.ms-excel", "text/plain", ""].includes(b.mime)
  )
    bad("請選擇 64 KB 以內的 UTF-8 CSV");
  const lines = raw.trim().split(/\r?\n/);
  if (lines.shift() !== "學號" || !lines.length || lines.length > 200)
    bad("第一列須為「學號」，每次限 1 至 200 筆");
  const codes = lines.map((s) => s.trim().toLowerCase());
  const found = await rows(
    db,
    `SELECT u.code,u.id,u.name,e.status FROM ff_users u LEFT JOIN ff_enrollments e ON e.student=u.id AND e.course=$1
 WHERE u.active AND u.role='student' AND u.code=ANY($2::text[])`,
    [id, codes],
  );
  const seen = new Set();
  return codes.map((code, i) => {
    const u = found.find((x) => x.code === code);
    const error = !/^[-a-z0-9_]{3,32}$/.test(code)
      ? "學號格式錯誤"
      : seen.has(code)
        ? "檔案內重複"
        : !u
          ? "找不到有效學生"
          : u.status === "active"
            ? "已在名單內"
            : "";
    seen.add(code);
    return { line: i + 2, code, error, name: u?.name || "", id: u?.id };
  });
}
const enroll = async (db, c, u, state) =>
  db.query(
    `INSERT INTO ff_enrollments(course,student,status) VALUES($1,$2,$3)
 ON CONFLICT(course,student) DO UPDATE SET status=excluded.status,changed=now()`,
    [c, u, state],
  );

export function courses(app, db, auth) {
  const manage = auth("teacher", "admin");
  const root = "/api/courses";
  app.get(root, auth(), async (req, res) => {
    const u = req.user;
    const list = await rows(
      db,
      base + " WHERE " + policy + " ORDER BY c.created_at DESC",
      [u.role, u.id],
    );
    const teachers =
      u.role === "admin"
        ? await rows(
            db,
            "SELECT id,name,code FROM ff_users WHERE active AND role='teacher' ORDER BY code",
          )
        : [];
    const announcements =
      u.role === "student"
        ? await rows(
            db,
            `SELECT a.title,a.posted,a.body,a.course FROM ff_announcements a
JOIN ff_courses c ON c.id=a.course JOIN ff_enrollments e ON e.course=c.id
WHERE e.student=$1 AND e.status='active' AND c.published AND NOT c.archived AND NOT a.hidden ORDER BY a.posted DESC LIMIT 5`,
            [u.id],
          )
        : [];
    res.json({ list, teachers, announcements });
  });
  app.get(root + "/:id/cover", auth(), async (req, res) => {
    const course = await access(db, req.user, req.params.id);
    const photo =
      course.cover === "custom" &&
      (await one(db, "SELECT image FROM ff_course_covers WHERE course=$1", [
        course.id,
      ]));
    if (!photo) return res.status(404).end();
    res.type("image/webp").send(photo.image);
  });
  app.get(root + "/legacy", auth("admin"), async (req, res) =>
    res.json(
      await rows(
        db,
        `SELECT v.id,v.payload->>'title' AS title FROM ff_videos v WHERE NOT EXISTS(SELECT 1 FROM ff_course_videos cv WHERE cv.video=v.id)`,
      ),
    ),
  );
  app.post(
    root + "/join",
    auth("student"),
    rateLimit({
      windowMs: 600000,
      limit: 12,
      keyGenerator: (req) => req.user.id,
      message: { error: "嘗試次數過多，請稍後再試" },
    }),
    async (req, res) => {
      const token = hash(text(req.body?.code, 64).toUpperCase());
      const status = await db.transaction(async (c) => {
        const invite = await one(
          c,
          "SELECT course FROM ff_course_invites WHERE digest=$1",
          [token],
        );
        const invalid = () => bad("邀請碼無效、已過期或已達使用上限");
        if (!invite) invalid();
        const id = invite.course;
        if (
          !(await one(
            c,
            "SELECT id FROM ff_courses WHERE id=$1 AND published AND NOT archived FOR UPDATE",
            [id],
          ))
        )
          invalid();
        const old = await one(
          c,
          "SELECT status FROM ff_enrollments WHERE course=$1 AND student=$2",
          [id, req.user.id],
        );
        if (["pending", "active"].includes(old?.status))
          conflict("已修課或等候審核中");
        const used = await one(
          c,
          `UPDATE ff_course_invites SET uses=uses+1 WHERE course=$1 AND digest=$2 AND enabled AND expires>clock_timestamp() AND uses<quota RETURNING approval`,
          [id, token],
        );
        if (!used) invalid();
        const state =
          used.approval || ["removed", "rejected"].includes(old?.status)
            ? "pending"
            : "active";
        await enroll(c, id, req.user.id, state);
        await audit(
          c,
          id,
          req.user,
          state === "pending" ? "申請加入課程" : "使用邀請碼加入",
        );
        return state;
      });
      res.json({ status });
    },
  );
  app.get(root + "/:id", auth(), async (req, res) => {
    const id = req.params.id,
      u = req.user;
    const course = await access(db, u, id);
    const chapters = await rows(
      db,
      "SELECT * FROM ff_chapters WHERE course=$1 AND NOT hidden ORDER BY position,title",
      [id],
    );
    const announcements = await rows(
      db,
      "SELECT * FROM ff_announcements WHERE course=$1 AND NOT hidden ORDER BY posted DESC",
      [id],
    );
    const videos = await videoList(db, id);
    const extra = {};
    if (u.role !== "student") {
      extra.roster = await roster(db, id);
      extra.invite = await one(
        db,
        "SELECT expires,quota,uses,enabled,approval FROM ff_course_invites WHERE course=$1",
        [id],
      );
      extra.logs = await rows(
        db,
        "SELECT u.name,l.action,l.happened FROM ff_course_log l JOIN ff_users u ON l.actor=u.id WHERE course=$1 ORDER BY l.id DESC LIMIT 100",
        [id],
      );
    }
    res.json({
      course,
      chapters,
      announcements,
      videos,
      ai:
        Boolean(process.env.GEMINI_API_KEY?.trim()) &&
        (await enabled(db, "ai")),
      ...extra,
    });
  });
  app.get(root + "/:id/export", manage, async (req, res) => {
    const { id } = await access(db, req.user, req.params.id);
    const list = await roster(db, id);
    await audit(db, id, req.user, "匯出修課名單");
    res
      .attachment("students.csv")
      .type("text/csv")
      .send(
        "\ufeff學號,姓名\r\n" +
          list
            .filter((r) => r.status === "active")
            .map((r) => quote(r.code) + "," + quote(r.name))
            .join("\r\n"),
      );
  });
  async function save(req, res) {
    const u = req.user,
      b = req.body || {},
      creating = !req.params.id,
      id = req.params.id || randomUUID();
    const args = [
      id,
      text(b.name),
      text(b.code, 32).toUpperCase(),
      text(b.cover, 20),
      text(b.description ?? "", 3000, false),
      number(b.year, 9999),
      text(b.term, 24),
      text(b.category, 60),
      text(b.schedule, 100),
      text(b.location, 100),
      b.published === true,
    ];
    if (!["orbit", "summit", "wave", "dusk", "custom"].includes(b.cover))
      bad("請選擇封面");
    try {
      await db.transaction(async (c) => {
        const original = creating ? null : await access(c, u, id, true);
        if (original?.archived) conflict("封存課程須先恢復");
        const photo =
          b.cover === "custom" && b.image !== undefined
            ? await normalizeCover(b.image)
            : null;
        if (b.cover === "custom" && !photo && original?.cover !== "custom")
          bad("請選擇一張圖片");
        const teacher = u.role === "admin" ? uuid(b.teacher) : u.id;
        if (
          !(await one(
            c,
            "SELECT id FROM ff_users WHERE id=$1 AND active AND role='teacher'",
            [teacher],
          ))
        )
          bad("請指定已核准教師");
        if (creating)
          await c.query(
            "INSERT INTO ff_courses(id,name,code,cover,description,year,term,category,schedule,location,published) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
            args,
          );
        else
          await c.query(
            "UPDATE ff_courses SET name=$2,code=$3,cover=$4,description=$5,year=$6,term=$7,category=$8,schedule=$9,location=$10,published=$11 WHERE id=$1",
            args,
          );
        if (photo)
          await c.query(
            "INSERT INTO ff_course_covers(course,image) VALUES($1,$2) ON CONFLICT(course) DO UPDATE SET image=excluded.image",
            [id, photo],
          );
        if (photo || (original && original.cover !== b.cover))
          await audit(c, id, u, "更新課程封面");
        await c.query(
          "INSERT INTO ff_course_teachers VALUES($1,$2) ON CONFLICT(course) DO UPDATE SET teacher=excluded.teacher",
          [id, teacher],
        );
        await audit(
          c,
          id,
          u,
          (creating ? "建立" : "更新") +
            "課程 " +
            args[2] +
            (b.published ? "（發布）" : "（草稿）"),
        );
        if (original && original.teacher !== teacher)
          await audit(c, id, u, "變更授課教師 " + teacher);
      });
    } catch (e) {
      if (e.code === "23505") conflict("課程代碼已使用");
      throw e;
    }
    res.json({ id });
  }
  app.post(root, manage, save);
  app.post(root + "/:id/edit", manage, save);
  app.post(root + "/:id/:op", manage, async (req, res) => {
    const { id, op } = req.params,
      u = req.user,
      b = req.body || {};

    const result = await db.transaction(async (c) => {
      const current = await access(c, u, id, true);
      if (current.archived && !["restore"].includes(op))
        conflict("請先恢復課程");
      let action,
        output = { ok: true };
      switch (op) {
        case "archive":
        case "restore":
          await c.query("UPDATE ff_courses SET archived=$2 WHERE id=$1", [
            id,
            op === "archive",
          ]);
          action = op === "archive" ? "封存課程" : "恢復課程";
          break;
        case "chapter":
        case "announce": {
          const chapter = op === "chapter",
            key = b.id ? uuid(b.id) : randomUUID();
          if (!b.id)
            await c.query(
              chapter
                ? "INSERT INTO ff_chapters(id,course,title,position) VALUES($1,$2,$3,$4)"
                : "INSERT INTO ff_announcements(id,course,title,body) VALUES($1,$2,$3,$4)",
              [
                key,
                id,
                text(b.title),
                chapter ? number(b.position, 9999) : text(b.body, 4000),
              ],
            );
          else if (
            !(await one(
              c,
              chapter
                ? "UPDATE ff_chapters SET title=$3,position=$4,hidden=$5 WHERE course=$1 AND id=$2 RETURNING id"
                : "UPDATE ff_announcements SET title=$3,body=$4,hidden=$5 WHERE course=$1 AND id=$2 RETURNING id",
              [
                id,
                key,
                text(b.title),
                chapter ? number(b.position, 9999) : text(b.body, 4000),
                b.hidden === true,
              ],
            ))
          )
            bad("項目不存在");
          if (chapter && b.hidden === true)
            await c.query(
              "UPDATE ff_course_videos SET chapter=NULL WHERE course=$1 AND chapter=$2",
              [id, key],
            );
          action =
            (b.hidden ? "隱藏" : b.id ? "修改" : "新增") +
            (chapter ? "章節 " : "公告 ") +
            b.title;
          output = { id: key };
          break;
        }
        case "assign": {
          const video = text(b.video, 11);
          if (u.role === "admin") {
            if (!(await one(c, "SELECT 1 FROM ff_videos WHERE id=$1", [video])))
              bad("影片不存在");
          } else if (
            !(await one(
              c,
              "SELECT 1 FROM ff_course_videos WHERE course=$1 AND video=$2",
              [id, video],
            ))
          )
            fail();
          await attachVideo(c, u, id, video, b.chapter);
          return output;
        }
        case "invite": {
          const code = randomBytes(10).toString("hex").toUpperCase();
          await c.query(
            `INSERT INTO ff_course_invites(course,digest,expires,quota,approval) VALUES($1,$2,now()+$3::int*interval '1 hour',$4,$5)
 ON CONFLICT(course) DO UPDATE SET digest=excluded.digest,expires=excluded.expires,quota=excluded.quota,approval=excluded.approval,enabled=true,uses=0`,
            [
              id,
              hash(code),
              number(b.hours, 8760),
              number(b.quota, 10000),
              b.approval === true,
            ],
          );
          action = "產生邀請碼";
          output = { code };
          break;
        }
        case "disable":
          await c.query(
            "UPDATE ff_course_invites SET enabled=false WHERE course=$1",
            [id],
          );
          action = "停用邀請碼";
          break;
        case "add":
        case "import":
        case "preview": {
          const parsed = await preview(
            c,
            id,
            op === "add"
              ? {
                  filename: "single.csv",
                  mime: "text/csv",
                  csv: "學號\n" + text(b.code, 32),
                }
              : b,
          );
          if (op === "preview") return { rows: parsed };
          if (
            parsed.some((r) => r.error) ||
            (op === "add" && parsed.length !== 1)
          )
            bad(parsed.find((r) => r.error)?.error || "請輸入單一學號");
          for (const r of parsed) await enroll(c, id, r.id, "active");
          action = "新增修課學生 " + parsed.map((r) => r.code).join("、");
          break;
        }
        case "remove":
        case "approve":
        case "reject": {
          const target = uuid(b.student),
            state = {
              remove: "removed",
              approve: "active",
              reject: "rejected",
            }[op];
          if (
            !(await one(
              c,
              "UPDATE ff_enrollments SET status=$3,changed=now() WHERE course=$1 AND student=$2 AND status=$4 RETURNING student",
              [id, target, state, op === "remove" ? "active" : "pending"],
            ))
          )
            conflict("修課狀態已變更");
          action =
            {
              remove: "移除修課資格 ",
              approve: "核准修課 ",
              reject: "退回申請 ",
            }[op] + target;
          break;
        }
        default:
          bad("不支援此操作");
      }
      await audit(c, id, u, action);
      return output;
    });
    res.json(result);
  });
}
