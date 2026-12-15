import {
  randomBytes,
  randomUUID,
  createHash,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { parseCookie } from "cookie";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";

const fields = "id,name,email,code,role,review,active";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const random = () => randomBytes(32).toString("hex");
const derive = (password, salt) =>
  promisify(scrypt)(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  });
const fail = (status, publicMessage) => {
  throw Object.assign(Error(publicMessage), { status, publicMessage });
};
const clean = (v) => (typeof v === "string" ? v.trim() : "");
async function hash(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    fail(400, "密碼長度須為 12 至 128 個字元");
  const salt = random();
  return salt + ":" + (await derive(password, salt)).toString("hex");
}
async function matches(password, stored) {
  const [salt, expected] = stored?.split(":") ?? [random(), null];
  const key = await derive(
    typeof password === "string" && password.length <= 128 ? password : "",
    salt,
  );
  return !!expected && timingSafeEqual(key, Buffer.from(expected, "hex"));
}
const log = (db, actor, action, target = null) =>
  db.query("INSERT INTO ff_audit(actor,action,target) VALUES($1,$2,$3)", [
    actor,
    action,
    target,
  ]);
async function revoke(db, id) {
  await db.query("DELETE FROM ff_sessions WHERE uid=$1", [id]);
  await db.query("DELETE FROM ff_resets WHERE uid=$1", [id]);
}
export async function register(db, input, bootstrap = false) {
  const name = clean(input.name),
    email = clean(input.email).toLowerCase(),
    code = clean(input.code).toLowerCase();
  if (
    !name ||
    name.length > 60 ||
    !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ||
    email.length > 254 ||
    !/^[-a-z0-9_]{3,32}$/.test(code)
  )
    fail(400, "請確認姓名、電子郵件及編號格式");
  if (!bootstrap && !["student", "teacher"].includes(input.role))
    fail(400, "請選擇學生或教師");
  const id = randomUUID(),
    password = await hash(input.password);
  const review = !bootstrap && input.role === "teacher" ? "pending" : "none";
  try {
    await db.transaction(async (c) => {
      if (bootstrap) {
        await c.query("LOCK TABLE ff_users IN EXCLUSIVE MODE");
        if (
          (await c.query("SELECT id FROM ff_users WHERE role='admin'")).rows
            .length
        )
          fail(409, "已有管理員");
      }
      await c.query(
        "INSERT INTO ff_users(id,name,email,code,password_hash,role,review) VALUES($1,$2,$3,$4,$5,$6,$7)",
        [
          id,
          name,
          email,
          code,
          password,
          bootstrap ? "admin" : "student",
          review,
        ],
      );
      await log(
        c,
        id,
        bootstrap
          ? "建立首位管理員"
          : review === "pending"
            ? "申請教師資格"
            : "學生註冊",
      );
    });
  } catch (e) {
    if (e.code === "23505") fail(409, "電子郵件或編號已使用");
    throw e;
  }
  return { id, review };
}

export function accounts(app, db) {
  const secure = process.env.NODE_ENV === "production";
  const cookie = secure ? "__Host-ff" : "ff_session";
  const opts = { httpOnly: true, secure, sameSite: "strict", path: "/" };
  const key = (req) =>
    digest(parseCookie(req.headers.cookie || "")[cookie] || "");
  const auth =
    (...roles) =>
    async (req, res, next) => {
      const { rows } = await db.query(
        `SELECT ${fields} FROM ff_users JOIN ff_sessions ON uid=id WHERE digest=$1 AND expires>now() AND active`,
        [key(req)],
      );
      req.user = rows[0];
      if (!req.user) fail(401, "請重新登入");
      if (roles.length && !roles.includes(req.user.role))
        fail(403, "沒有操作權限");
      next();
    };
  app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (
      req.method !== "GET" &&
      (!req.is("application/json") ||
        req.get("X-FocusFlow") !== "1" ||
        (req.get("Sec-Fetch-Site") &&
          !["same-origin", "none"].includes(req.get("Sec-Fetch-Site"))))
    )
      fail(403, "請從本站操作");
    next();
  });
  const limit = rateLimit({
    windowMs: 15 * 60000,
    limit: 20,
    skipSuccessfulRequests: true,
    message: { error: "嘗試次數過多，請稍後再試" },
  });
  app.post(
    "/api/register",
    rateLimit({ windowMs: 60000, limit: 10, message: { error: "請稍後再試" } }),
    async (req, res) =>
      res.status(201).json(await register(db, req.body ?? {})),
  );
  function login(admin) {
    return async (req, res) => {
      const login = clean(req.body?.login).toLowerCase();
      if (login.length > 254) fail(400, "帳號過長");
      const u = (
        await db.query(
          "SELECT *,locked_until>now() AS locked FROM ff_users WHERE email=$1 OR code=$1",
          [login],
        )
      ).rows[0];
      const valid =
        !u?.locked && (await matches(req.body?.password, u?.password_hash));
      const token = random();
      const success = await db.transaction(async (c) => {
        const row =
          u &&
          (
            await c.query(
              "SELECT *,locked_until>now() AS locked FROM ff_users WHERE id=$1 FOR UPDATE",
              [u.id],
            )
          ).rows[0];
        if (
          u?.locked ||
          !valid ||
          !row?.active ||
          row.locked ||
          row.password_hash !== u.password_hash ||
          (row.role === "admin") !== admin
        ) {
          if (row && !row.locked && !valid && !u.locked)
            await c.query(
              "UPDATE ff_users SET failures=(failures+1)%5,locked_until=CASE WHEN failures>=4 THEN now()+interval '15 minutes' END WHERE id=$1",
              [row.id],
            );
          await log(c, null, "登入失敗", row?.id);
          return false;
        }
        await c.query(
          "UPDATE ff_users SET failures=0,locked_until=NULL WHERE id=$1",
          [u.id],
        );
        await c.query(
          "DELETE FROM ff_sessions WHERE uid=$1 AND expires<=now()",
          [u.id],
        );
        await c.query(
          "INSERT INTO ff_sessions VALUES($1,$2,now()+interval '12 hours')",
          [digest(token), u.id],
        );
        await log(c, u.id, "登入成功");
        return true;
      });
      if (!success) fail(401, "登入失敗，請確認帳號、密碼、入口或稍後再試");
      res
        .cookie(cookie, token, { ...opts, maxAge: 43200000 })
        .json({ ok: true });
    };
  }
  app.post("/api/login", limit, login(false));
  app.post("/api/admin/login", limit, login(true));
  app.post("/api/logout", async (req, res) => {
    const row = (
      await db.query("DELETE FROM ff_sessions WHERE digest=$1 RETURNING uid", [
        key(req),
      ])
    ).rows[0];
    if (row) await log(db, row.uid, "登出");
    res.clearCookie(cookie, opts).json({ ok: true });
  });
  app.get("/api/me", auth(), (req, res) => res.json(req.user));
  app.post("/api/profile", auth(), async (req, res) => {
    const name = clean(req.body?.name);
    if (!name || name.length > 60) fail(400, "姓名須為 1 至 60 個字元");
    await db.query("UPDATE ff_users SET name=$1 WHERE id=$2", [
      name,
      req.user.id,
    ]);
    res.json({ ok: true });
  });
  async function change(c, id, password, action) {
    await c.query(
      "UPDATE ff_users SET password_hash=$1,failures=0,locked_until=NULL WHERE id=$2",
      [password, id],
    );
    await revoke(c, id);
    await log(c, id, action);
  }
  app.post("/api/password", auth(), limit, async (req, res) => {
    const { id } = req.user;
    const old = (
      await db.query("SELECT password_hash FROM ff_users WHERE id=$1", [id])
    ).rows[0].password_hash;
    if (!(await matches(req.body?.current, old))) fail(400, "目前密碼不正確");
    const password = await hash(req.body.password);
    await db.transaction(async (c) => {
      if (
        !(
          await c.query(
            "SELECT id FROM ff_users WHERE id=$1 AND password_hash=$2 AND active FOR UPDATE",
            [id, old],
          )
        ).rows.length
      )
        fail(401, "請重新登入");
      await change(c, id, password, "變更密碼");
    });
    res.clearCookie(cookie, opts).json({ ok: true });
  });
  app.post(
    "/api/forgot",
    rateLimit({ windowMs: 900000, limit: 5, message: { error: "請稍後再試" } }),
    async (req, res) => {
      const send = app.locals.sendReset;
      if (!send) fail(503, "尚未設定重設密碼郵件服務，請聯絡管理員");
      const email = clean(req.body?.email).toLowerCase();
      const token = random();
      const result = await db.query(
        `INSERT INTO ff_resets(uid,digest,expires) SELECT id,$1,now()+interval '20 minutes' FROM ff_users WHERE email=$2 AND active
 ON CONFLICT(uid) DO UPDATE SET digest=excluded.digest,expires=excluded.expires RETURNING uid`,
        [digest(token), email],
      );
      res.json({ ok: true });
      if (result.rows.length)
        send(email, token).catch(() => console.error("重設郵件傳送失敗"));
    },
  );
  app.post("/api/reset", limit, async (req, res) => {
    const token = digest(clean(req.body?.token));
    const password = await hash(req.body?.password);
    await db.transaction(async (c) => {
      const row = (
        await c.query(
          `SELECT id FROM ff_users WHERE active AND id=(SELECT uid FROM ff_resets WHERE digest=$1) FOR UPDATE`,
          [token],
        )
      ).rows[0];
      if (
        !row ||
        !(
          await c.query(
            "DELETE FROM ff_resets WHERE uid=$1 AND digest=$2 AND expires>now() RETURNING uid",
            [row.id, token],
          )
        ).rows.length
      )
        fail(400, "連結已失效，請重新申請");
      await change(c, row.id, password, "重設密碼");
    });
    res.json({ ok: true });
  });
  app.get("/api/admin/users", auth("admin"), async (req, res) =>
    res.json(
      (
        await db.query(
          `SELECT ${fields} FROM ff_users ORDER BY created_at DESC`,
        )
      ).rows,
    ),
  );
  app.get("/api/admin/audit", auth("admin"), async (req, res) =>
    res.json(
      (
        await db.query(
          "SELECT happened,action,a.code AS actor,b.code AS target FROM ff_audit l LEFT JOIN ff_users a ON l.actor=a.id LEFT JOIN ff_users b ON b.id=l.target ORDER BY l.id DESC LIMIT 100",
        )
      ).rows,
    ),
  );
  app.post("/api/admin/users/:id", auth("admin"), async (req, res) => {
    const { id } = req.params;
    const actions = {
      approve: ["role='teacher',review='approved'", "核准教師"],
      reject: ["role='student',review='rejected'", "退回教師申請"],
      student: ["role='student',review='none'", "改為學生"],
      teacher: ["role='teacher',review='approved'", "授予教師資格"],
      disable: ["active=false", "停用帳號"],
      enable: ["active=true", "啟用帳號"],
    };
    const op = req.body?.action;
    if (
      typeof op !== "string" ||
      !Object.hasOwn(actions, op) ||
      !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
    )
      fail(400, "不支援此操作");
    await db.transaction(async (c) => {
      const u = (
        await c.query(
          "SELECT role,review FROM ff_users WHERE id=$1 FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (!u || u.role === "admin") fail(403, "不可變更管理員帳號");
      if (["approve", "reject"].includes(op) && u.review !== "pending")
        fail(409, "此申請已處理");
      if (u.review === "pending" && ["teacher", "student"].includes(op))
        fail(409, "請先審核教師資格");
      await c.query("UPDATE ff_users SET " + actions[op][0] + " WHERE id=$1", [
        id,
      ]);
      await revoke(c, id);
      await log(c, req.user.id, actions[op][1], id);
    });
    res.json({ ok: true });
  });
  if (process.env.SMTP_URL && process.env.APP_URL && process.env.MAIL_FROM) {
    if (
      !process.env.SMTP_URL.startsWith("smtps://") ||
      !process.env.APP_URL.startsWith("https://")
    )
      throw Error("郵件服務與網站需使用安全連線");
    const transport = nodemailer.createTransport(process.env.SMTP_URL);
    const origin = new URL(process.env.APP_URL).origin;
    app.locals.sendReset = async (to, token) =>
      transport.sendMail({
        from: process.env.MAIL_FROM,
        to,
        subject: "FocusFlow AI 智慧學習平台｜重設密碼",
        text:
          "請於 20 分鐘內開啟下列連結重設密碼，若非本人申請請忽略。\n" +
          origin +
          "/#reset=" +
          token,
      });
  }
  return auth;
}
