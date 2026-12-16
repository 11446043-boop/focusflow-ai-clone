import { app } from "../tour-app.js";
import { once } from "node:events";
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => server.close());
const url = "http://127.0.0.1:" + server.address().port;
test("免登入站首頁、健康檢查、影片及教材直接開放", async () => {
  const r = await fetch(url);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("www-authenticate"), null);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal((await (await fetch(url + "/api/health")).json()).mode, "tour");
  assert.equal((await (await fetch(url + "/lessons.json")).json()).length, 2);
});
test("展示站不提供帳號、管理、資料庫、LINE、模型及寫入 API", async () => {
  for (const p of [
    "/api/login",
    "/api/admin/login",
    "/api/admin/users",
    "/api/admin/services",
    "/api/me",
    "/api/courses",
    "/api/ask",
    "/line/webhook",
    "/api/register",
    "/api/demo-login",
    "/app.js",
    "/protected.js",
    "/.env",
    "/scripts/lab.js",
  ]) {
    for (const method of ["GET", "POST"]) {
      const r = await fetch(url + p, {
        method,
        headers: { cookie: "role=admin" },
      });
      assert.equal(r.status, 404, p);
      assert.equal(r.headers.get("www-authenticate"), null);
    }
  }
});
test("六部操作教學支援分段、H.264、AAC 與繁體中文 WebVTT", async () => {
  for (const id of ["upload", "course", "ask", "seek", "short", "line"]) {
    const path = "/guides/" + id;
    const r = await fetch(url + path + ".mp4", {
      headers: { range: "bytes=0-15" },
    });
    assert.equal(r.status, 206);
    assert.equal(
      Buffer.from(await r.arrayBuffer()).toString("ascii", 4, 8),
      "ftyp",
    );
    const v = await fetch(url + path + ".vtt");
    assert.match(v.headers.get("content-type"), /text\/vtt/);
    const captions = await v.text();
    assert.match(captions, /^WEBVTT/);
    assert.match(captions, /\p{Script=Han}/u);
    assert.ok(captions.split("-->").length >= 6);
    const probe = JSON.parse(
      execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_name:format=duration",
        "-of",
        "json",
        "tour" + path + ".mp4",
      ]),
    );
    assert.deepEqual(
      probe.streams.map((s) => s.codec_name),
      ["h264", "aac"],
    );
    assert.ok(probe.format.duration > 12);
  }
});
