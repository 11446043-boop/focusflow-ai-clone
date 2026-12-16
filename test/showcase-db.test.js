import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import pg from "pg";
import {
  showcaseURL,
  showcasePool,
  checkSecrets,
  failure,
} from "../showcase-db.js";
const pass = randomUUID() + "@#:/?";
const base =
  "postgresql://user:" +
  encodeURIComponent(pass) +
  "@ep-lab.neon.tech/focusflow_showcase";
const query = "?sslmode=require&channel_binding=require";
test("Neon 直接及連線池網址保留密碼編碼，強制憑證驗證及通道綁定", () => {
  for (const host of ["ep-lab", "ep-lab-pooler"]) {
    const raw = base.replace("ep-lab", host) + query;
    const opts = showcasePool(raw);
    const client = new opts.Client(opts);
    assert.equal(client.host, host + ".neon.tech");
    assert.equal(client.password === pass, true);
    assert.equal(client.ssl.rejectUnauthorized, true);
    assert.equal(client.enableChannelBinding, true);
    assert.equal(client.connectionParameters.statement_timeout, false);
    assert.throws(() => opts.onConnect({}), { code: "FF_BINDING" });
    let blocked;
    client.connection.stream.destroy = (e) => {
      blocked = e.code;
    };
    client._handleAuthSASL({ mechanisms: ["SCRAM-SHA-256"] });
    assert.equal(blocked, "FF_BINDING");
  }
});
test("無參數的遠端及只有 sslmode 的連線維持 TLS", () => {
  for (const q of [
    "",
    "?sslmode=verify-full",
    "?sslmode=require",
    "?channel_binding=prefer",
  ]) {
    const c = new pg.Client(showcasePool(base + q));
    assert.equal(c.ssl.rejectUnauthorized, true);
  }
});
test("禁止任意參數、重複設定、降級及切換資料庫", () => {
  for (const q of [
    "?sslmode=disable",
    "?sslmode=no-verify",
    "?sslmode=require&sslmode=require",
    "?host=localhost",
    "?options=x",
    "?ssl=false",
    "?channel_binding=disable",
    "?sslrootcert=x",
    "?database=x",
    "#secret",
    "/other",
  ]) {
    assert.throws(() => showcaseURL(base + q));
  }
  assert.throws(() => showcaseURL(base.replace("focusflow_showcase", "other")));
});
test("初始化密碼不可過短、重複、空白或缺漏", () => {
  const values = Array.from({ length: 5 }, () => randomUUID());
  checkSecrets(values, 20);
  for (const v of [
    undefined,
    " ",
    " ".repeat(30),
    values[0],
    randomUUID().slice(0, 19),
  ]) {
    assert.throws(() => checkSecrets([...values, v], 20));
  }
});
test("分階段失敗只呈現安全訊息，拒絕同時指定其他資料庫", () => {
  for (const [env, match] of [
    [{ DATABASE_URL: base }, /環境檢查/],
    [{ SHOWCASE_DATABASE_URL: base + "?secret=" + randomUUID() }, /展示庫網址/],
    [{ JWT_SECRET: randomUUID() }, /入口密碼/],
  ]) {
    const r = spawnSync(process.execPath, ["protected.js"], {
      env: {
        NODE_ENV: "production",
        DEMO_LOGIN: "false",
        SHOWCASE_DATABASE_URL: base + query,
        ...env,
      },
      encoding: "utf8",
    });
    assert.equal(r.status, 1);
    assert.match(r.stderr, match);
    assert.ok(
      ![pass, "neon.tech", ...Object.values(env)].some((s) =>
        (r.stdout + r.stderr).includes(s),
      ),
    );
  }
  assert.equal(
    failure("測試", { message: base, code: pass }),
    "[展示站] 啟動失敗｜測試",
  );
  assert.match(
    failure("測試", { message: base, code: "28P01" }),
    /帳號或密碼不符/,
  );
});
