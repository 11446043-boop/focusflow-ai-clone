import { randomUUID } from "node:crypto";
import { access } from "./courses.js";
import { decodeMovie, requireOK, stream, staff } from "./media.js";
export function shorts(app, db, auth, parser) {
  const root = "/api/shorts/:course";
  async function read(req, file) {
    const course = await access(db, req.user, req.params.course);
    requireOK(!course.archived, "課程封存", 403);
    return (
      await db.query(
        "SELECT " +
          (file ? "bytes,mime" : "id,title,theme,status,reason") +
          " FROM ff_shorts WHERE course=$1 AND ($2 OR author=$3 OR status='live') AND ($4::uuid IS NULL OR id=$4) ORDER BY created DESC",
        [
          course.id,
          req.user.role !== "student",
          req.user.id,
          req.params.clip || null,
        ],
      )
    ).rows;
  }
  app.get(root, auth(), async (req, res) => res.json(await read(req, false)));
  app.get(root + "/:clip", auth(), async (req, res) =>
    stream(req, res, (await read(req, true))[0]),
  );
  app.post("/api/publish/:course", auth(), parser, async (req, res) => {
    const { file, title, theme } = req.body;
    const course = await access(db, req.user, req.params.course);
    requireOK(
      !course.archived &&
        typeof title === "string" &&
        title.trim() &&
        title.length <= 60 &&
        ["orbit", "wave", "summit"].includes(theme),
    );
    const movie = await decodeMovie(file, true);
    const id = randomUUID();
    await db.transaction(async (c) => {
      requireOK(!(await access(c, req.user, course.id, true)).archived);
      await c.query(
        "INSERT INTO ff_shorts(id,course,author,title,theme,bytes,mime) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [id, course.id, req.user.id, title, theme, ...movie],
      );
      await log(c, req, id, "送審");
    });
    res.json({ id });
  });
  app.post(root + "/:clip", auth("teacher", "admin"), async (req, res) => {
    const course = await staff(db, req);
    const { status, reason = "" } = req.body;
    const labels = {
      approved: "核准",
      returned: "退回",
      live: "發布",
      offline: "下架",
    };
    const before = {
      approved: ["pending"],
      returned: ["pending"],
      live: ["approved", "offline"],
      offline: ["live"],
    }[status];
    requireOK(
      typeof status === "string" &&
        Array.isArray(before) &&
        typeof reason === "string" &&
        reason.length <= 200 &&
        (status !== "returned" || reason.trim()),
    );
    await db.transaction(async (c) => {
      requireOK(!(await access(c, req.user, course, true)).archived);
      const r = await c.query(
        "UPDATE ff_shorts SET status=$1,reason=$2 WHERE course=$3 AND id=$4 AND status=ANY($5::text[]) RETURNING id",
        [
          status,
          status === "returned" ? reason : "",
          course,
          req.params.clip,
          before,
        ],
      );
      requireOK(r.rows.length, "狀態已變更或無此短片", 409);
      await log(c, req, req.params.clip, labels[status]);
    });
    res.json({ ok: true });
  });
}
function log(c, req, id, action) {
  return c.query(
    "INSERT INTO ff_course_log(course,actor,action) VALUES($1,$2,$3)",
    [req.params.course, req.user.id, action + "短片 " + id],
  );
}
