import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { createTutor } from "../tour-ai.js";
import {
  AnalysisCache,
  mergedRanges,
  progressOf,
  recommend,
} from "../tour/study.js";

const quiz = {
  question: "哪個不重複？",
  choices: ["姓名", "學號"],
  correct: 1,
  source: 0,
  why: "可唯一識別",
};
const map = { topic: "主鍵", points: ["不可重複"], source: 0 };
function fixture(t, fn) {
  const dir = mkdtempSync(join(tmpdir(), "ff16-"));
  t.after(() => rmSync(dir, { force: true, recursive: true }));
  return createTutor({
    env: { GEMINI_API_KEY: randomUUID() },
    directory: dir,
    request: async (url, o) =>
      Response.json({
        candidates: [
          {
            finishReason: "STOP",
            content: {
              parts: [{ text: JSON.stringify(fn(JSON.parse(o.body))) }],
            },
          },
        ],
      }),
  });
}
test("測驗與心智圖僅允許本片來源，保留來源索引及字幕秒數", async (t) => {
  for (const [task, item] of Object.entries({ quiz, map })) {
    const service = fixture(t, (data) => {
      assert.doesNotMatch(data.contents[0].parts[0].text, /修課表/);
      assert.ok(
        data.generationConfig.responseSchema.required.includes("items"),
      );
      return { answer: "練習", sources: [2], items: [item] };
    });
    const result = await service.run(
      { task, scope: "current", video: 0 },
      "browser",
    );
    assert.deepEqual(result.items, [item]);
    assert.equal(result.sources[0].t, 16);
  }
});
test("直接分析 YouTube 的心智圖沿用影音證據與時鐘格式", async (t) => {
  const service = fixture(t, () => ({
    observed: true,
    answer: "概念",
    items: [map],
    sources: [{ timestamp: "06:22", text: "影片證據" }],
  }));
  const result = await service.run(
    {
      task: "map",
      scope: "current",
      video: 2,
      youtube: { id: "M7lc1UVf-VE", title: "測試影片" },
    },
    "a",
  );
  assert.equal(result.evidence, "youtube-estimate");
  assert.equal(result.sources[0].t, 382);
});
test("拒絕來源越界、題目重複選項、答案超出範圍、空白分支", async (t) => {
  for (const [task, item] of [
    ["quiz", { ...quiz, source: 1 }],
    ["quiz", { ...quiz, correct: -1 }],
    ["quiz", { ...quiz, choices: ["a", "a"] }],
    ["map", { ...map, points: [] }],
  ]) {
    const service = fixture(t, () => ({
      answer: "練習",
      sources: [0],
      items: [item],
    }));
    await assert.rejects(
      service.run({ task, video: 1, scope: "current" }, "a"),
      { status: 502 },
    );
  }
});
test("分頁分析快取可清除，十五分鐘到期，最多二十筆", () => {
  let now = 0;
  const cache = new AnalysisCache(() => now);
  cache.set("a", 1);
  assert.equal(cache.get("a"), 1);
  now = 900000;
  assert.equal(cache.get("a"), undefined);
  for (let i = 0; i < 21; i++) cache.set(i, i);
  assert.equal(cache.get(0), undefined);
  assert.equal(cache.get(20), 20);
  cache.clear();
  assert.equal(cache.get(20), undefined);
});
test("觀看區間合併排除跳過與重播，推薦優先複習錯題，再建議續看", () => {
  const ranges = mergedRanges([
    [0, 8],
    [4, 10],
    [18, 20],
    [5, 6],
  ]);
  const state = { ranges, duration: 24, pos: 20 };
  assert.equal(progressOf(state), 50);
  assert.equal(recommend([state], 0).time, 20);
  state.review = 0;
  assert.equal(recommend([state], 0).time, 0);
  state.review = null;
  state.done = true;
  assert.equal(recommend([state, { ranges: [] }], 0).i, 1);
});
