import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { lab } from "../scripts/lab.js";
import { register } from "../accounts.js";
const { db, url, appServer, close } = await lab();
after(close);
const password = randomUUID();
function account(code, role = "student") {
  return {
    role,
    code,
    email: code + "@example.invalid",
    name: "測試",
    password,
  };
}
async function call(path, status, body, cookie = "", csrf = true) {
  const r = await fetch(url + "/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      cookie,
      "Content-Type": "application/json",
      ...(csrf ? { "X-FocusFlow": "1" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json();
  assert.equal(r.status, status, path + " " + (data.error || ""));
  const set = r.headers.get("set-cookie");
  if (set) {
    assert.match(set, /HttpOnly/);
    assert.match(set, /SameSite=Strict/);
  }
  return { ...data, cookie: set?.split(";")[0] };
}
async function login(login, admin = false, pw = password) {
  return (
    await call(admin ? "admin/login" : "login", 200, { login, password: pw })
  ).cookie;
}
await register(db, account("a01"), true);
const admin = await login("a01", true);
test("管理員只能初始化一次，拒絕自行註冊、錯誤入口與示範登入", async () => {
  await assert.rejects(register(db, account("a02"), true));
  await call("register", 400, account("boss", "admin"));
  await call("login", 401, { login: "a01", password });
  await call("demo-login", 403, { role: "admin" });
  assert.equal((await call("demo-users", 200)).enabled, false);
});
test("學生雙識別登入、個人資料、拒絕越權與缺少防偽標頭，登出失效", async () => {
  const s = account("s01");
  await call("register", 201, s);
  await call("register", 409, s);
  const cookie = await login(s.email);
  await call("videos", 403, {}, cookie);
  await call("admin/users", 403, null, cookie);
  await call("admin/login", 401, { login: s.code, password });
  await call("profile", 403, { name: "測試" }, cookie, false);
  await call("profile", 200, { name: "新名稱", role: "admin" }, cookie);
  const me = await call("me", 200, null, cookie);
  assert.equal(me.role, "student");
  assert.equal(me.name, "新名稱");
  assert(!me.password_hash);
  await call("logout", 200, {}, cookie);
  await call("me", 401, null, cookie);
  await login(s.code);
});
test("待審教師不能新增影片，核准、降級、停用會立即撤銷工作階段", async () => {
  const { id } = await call("register", 201, account("t01", "teacher"));
  const path = "admin/users/" + id;
  let cookie = await login("t01");
  await call("videos", 403, {}, cookie);
  await call(path, 403, { action: "approve" }, cookie);
  await call(path, 200, { action: "approve" }, admin);
  await call("me", 401, null, cookie);
  cookie = await login("t01");
  assert.equal((await call("me", 200, null, cookie)).role, "teacher");
  await call("videos", 400, {}, cookie);
  await call("admin/audit", 403, null, cookie);
  await call(path, 200, { action: "student" }, admin);
  await call("videos", 401, null, cookie);
  cookie = await login("t01");
  await call("videos", 403, {}, cookie);
  await call(path, 200, { action: "disable" }, admin);
  await call("me", 401, null, cookie);
  await call("login", 401, { login: "t01", password });
  await call(path, 200, { action: "enable" }, admin);
  await login("t01");
  assert(
    Object.values(await call("admin/audit", 200, null, admin)).some(
      (r) => r?.action === "核准教師",
    ),
  );
});
test("密碼變更撤銷多組登入、郵件模擬、單次重設", async () => {
  const s = account("s02");
  await call("register", 201, s);
  const a = await login(s.code),
    b = await login(s.email);
  const next = randomUUID();
  await call("password", 200, { current: password, password: next }, a);
  await call("me", 401, null, b);
  await call("login", 401, { login: s.code, password });
  const active = await login(s.code, false, next);
  await call("forgot", 503, { email: s.email });
  let token;
  appServer.locals.sendReset = async (email, value) => {
    assert.equal(email, s.email);
    token = value;
  };
  await call("forgot", 200, { email: s.email });
  const payload = { token, password: randomUUID() };
  await call("reset", 200, payload);
  await call("reset", 400, payload);
  await call("videos", 401, null, active);
  await login(s.code, false, payload.password);
});
test("連續五次失敗後暫停登入", async () => {
  await call("register", 201, account("s03"));
  for (let i = 0; i < 5; i++)
    await call("login", 401, { login: "s03", password: randomUUID() });
  await call("login", 401, { login: "s03", password });
});
test("退回申請、禁止升級為管理員，工作階段到期後拒絕操作", async () => {
  const s = account("t04", "teacher");
  const { id } = await call("register", 201, s);
  const path = "admin/users/" + id;
  await call(path, 400, { action: "admin" }, admin);
  await call(path, 200, { action: "reject" }, admin);
  const session = await login(s.code);
  const me = await call("me", 200, null, session);
  assert.equal(me.role, "student");
  assert.equal(me.review, "rejected");
  await call("videos", 403, {}, session);
  const { rows } = await db.query(
    "SELECT password_hash,digest FROM ff_users JOIN ff_sessions ON uid=id WHERE id=$1",
    [id],
  );
  assert.notEqual(rows[0].password_hash, password);
  assert.notEqual(rows[0].digest, session.split("=")[1]);
  await db.query(
    "UPDATE ff_sessions SET expires=now()-interval '1 second' WHERE uid=$1",
    [id],
  );
  await call("me", 401, null, session);
});
