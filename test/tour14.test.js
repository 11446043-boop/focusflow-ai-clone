import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import test from "node:test";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { randomUUID } from "node:crypto";
import { youtubeId, embedUrl, readCues, chunks } from "../tour/youtube.js";
import { createApp } from "../tour-app.js";

test(
  "真正的部署入口在無效的外部設定下仍能開埠，回應健康檢查與首頁",
  { timeout: 15000 },
  async (t) => {
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = listener.address().port;
    await new Promise((resolve) => listener.close(resolve));
    const secret = randomUUID();
    const child = spawn(process.execPath, ["online.js"], {
      env: {
        NODE_ENV: "production",
        PORT: String(port),
        RENDER: "true",
        TOUR_QUOTA_DATABASE_URL: "invalid",
        TOUR_URL: "invalid",
        GEMINI_API_KEY: secret,
      },
    });
    t.after(() => child.kill());
    let log = "";
    child.stdout.on("data", (d) => (log += d));
    child.stderr.on("data", (d) => (log += d));
    for (
      let i = 0;
      i < 100 && !log.includes("已就緒") && child.exitCode === null;
      i++
    )
      await new Promise((r) => setTimeout(r, 80));
    assert.equal(log.includes(secret), false);
    assert.match(log, /已監聽.*\n.*已就緒/);
    const origin = "http://127.0.0.1:" + port;
    for (const method of ["GET", "HEAD"]) {
      const r = await fetch(origin + "/api/health", {
        method,
        signal: AbortSignal.timeout(2000),
      });
      assert.equal(r.status, 200);
      if (method === "GET")
        assert.deepEqual(await r.json(), {
          ok: true,
          version: "1.5.0",
          mode: "tour",
        });
    }
    const home = await fetch(origin);
    assert.match(
      home.headers.get("content-security-policy"),
      /frame-src https:\/\/www.youtube-nocookie.com;/,
    );
    assert.match(await home.text(), /tour.js/);
  },
);
test("雲端模型尚未回覆時健康檢查仍能獨立完成", async (t) => {
  const { promise, resolve } = Promise.withResolvers(),
    started = Promise.withResolvers();
  const directory = mkdtempSync(tmpdir() + "/health-");
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const server = createApp({
    env: { GEMINI_API_KEY: randomUUID() },
    request: () => {
      started.resolve();
      return promise;
    },
    directory,
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const pending = fetch(base + "/api/tour/ai", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-FocusFlow": "tour" },
    body: JSON.stringify({
      task: "analysis",
      video: 2,
      extra: [{ title: "測試", cues: [{ text: "字幕", t: 1.25 }] }],
    }),
  });
  await Promise.race([
    started.promise,
    pending.then(() => assert.fail("助教提前回覆")),
  ]);
  try {
    const health = await fetch(base + "/api/health", {
      signal: AbortSignal.timeout(1500),
    });
    assert.equal(health.status, 200);
  } finally {
    resolve(
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [
                { text: JSON.stringify({ answer: "測試", sources: [0] }) },
              ],
            },
          },
        ],
      }),
    );
  }
  assert.equal((await (await pending).json()).sources[0].t, 1.25);
});
test("只取官方 YouTube 網址的識別碼，捨棄分享追蹤參數", () => {
  const id = "M7lc1UVf-VE";
  for (const path of [
    "youtu.be/",
    "www.youtube.com/watch?v=",
    "m.youtube.com/shorts/",
    "youtube.com/live/",
    "www.youtube-nocookie.com/embed/",
  ])
    assert.equal(
      youtubeId(
        "https://" + path + id + (path.includes("?") ? "&" : "?") + "si=test",
      ),
      id,
    );
  for (const input of [
    "https://youtube.com.example.org/watch?v=" + id,
    "https://youtu.be/" + id + "/bad",
    "https://u@youtube.com/watch?v=" + id,
    "javascript:bad",
    "https://youtu.be/short",
  ])
    assert.equal(youtubeId(input), null);
  assert.equal(
    new URL(embedUrl(id, 8.75, true)).searchParams.get("start"),
    "8",
  );
  assert.throws(() => embedUrl("../secret"));
});
test("授權 SRT、VTT、分行逐字稿精確解析，處理重疊時間並去除標籤", () => {
  assert.deepEqual(
    readCues("1\r\n00:01:02,125 --> 00:01:03,200\r\n<b>第一句</b>"),
    [{ t: 62.125, text: "第一句" }],
  );
  assert.deepEqual(
    readCues("WEBVTT\n\n00:08.000 --> 00:09.000 align:center\n關鍵"),
    [{ t: 8, text: "關鍵" }],
  );
  assert.deepEqual(readCues("0:02\n前言\n0:02 範例\n1:02:01 重點"), [
    { t: 2, text: "前言 範例" },
    { t: 3721, text: "重點" },
  ]);
  for (const bad of [
    "",
    "00:77 格式錯誤",
    "0:06 第一\n0:05 第二",
    "00:03.000 --> 00:02.000\n倒序",
    "x".repeat(250001),
  ])
    assert.throws(() => readCues(bad));
});
test("長字幕分段不漏字，不超過 Gemini 輸入限制", () => {
  const rows = Array.from({ length: 240 }, (_, t) => ({
    t,
    text: t % 90 === 0 ? "字".repeat(5500) : "說明",
  }));
  const groups = chunks(rows);
  assert.deepEqual(groups.flat(), rows);
  for (const group of groups)
    assert.ok(
      group.length <= 100 && group.map((c) => c.text).join("").length <= 6000,
    );
});
