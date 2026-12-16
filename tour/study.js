// 學習紀錄只屬於這台裝置。分頁快取不跨瀏覽器、也不寫入資料庫。
const memory = new Map();
export class AnalysisCache {
  entries = new Map();
  constructor(now = Date.now) {
    this.now = now;
  }
  get(key) {
    const item = this.entries.get(key);
    if (item && this.now() < item.until) return item.value;
    this.entries.delete(key);
  }
  set(key, value) {
    this.entries.delete(key);
    if (this.entries.size >= 20)
      this.entries.delete(this.entries.keys().next().value);
    this.entries.set(key, { value, until: this.now() + 900000 });
  }
  clear() {
    this.entries.clear();
  }
}
export function mergedRanges(ranges) {
  const result = [];
  for (const [a, b] of ranges.slice().sort((x, y) => x[0] - y[0])) {
    if (!Number.isFinite(a) || !Number.isFinite(b) || a < 0 || b <= a) continue;
    const last = result.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else result.push([a, b]);
  }
  return result;
}
export function progressOf(state) {
  if (!state.duration) return 0;
  const played = state.ranges.reduce((s, [a, b]) => s + b - a, 0);
  return Math.min(100, Math.floor((100 * played) / state.duration));
}
export function recommend(states, index) {
  const current = states[index];
  if (current.review != null)
    return {
      i: index,
      time: current.review,
      reason: "上次測驗答錯的概念，回看片段再試一次",
    };
  if (!current.done && progressOf(current) < 95)
    return {
      i: index,
      time: current.pos || 0,
      reason: current.pos
        ? "從上次停下的地方繼續"
        : "先觀看影片，記下第一個疑問",
    };
  const next = states.findIndex(
    (s, i) => i !== index && !s.done && progressOf(s) < 95,
  );
  if (next >= 0)
    return {
      i: next,
      time: states[next].pos || 0,
      reason: "接著看尚未完成的教材",
    };
  return { i: index, reason: "本輪已看完，試著整理一份複習筆記" };
}
function key(l, i) {
  if (i < 2) return "ff16.lesson." + i;
  if (l.youtube) return "ff16.yt." + l.youtube;
  return l;
}
export function stateFor(l, i) {
  const id = key(l, i);
  if (!memory.has(id)) {
    let state = { ranges: [], notes: [] };
    try {
      const raw =
        typeof id === "string" && JSON.parse(localStorage.getItem(id));
      if (Array.isArray(raw?.notes) && Array.isArray(raw.ranges)) state = raw;
    } catch {}
    memory.set(id, state);
  }
  return memory.get(id);
}
export function save(l, i) {
  const id = key(l, i);
  if (typeof id === "string") {
    try {
      localStorage.setItem(id, JSON.stringify(memory.get(id)));
    } catch {
      return false;
    }
  }
  return true;
}
export function studyPanel({
  lessons,
  active,
  esc,
  stamp,
  jump,
  toast,
  cache,
}) {
  const l = lessons[active],
    states = lessons.map(stateFor),
    s = states[active];
  const box = document.querySelector("#study");
  const el = (selector) => box.querySelector(selector);
  const video = document.querySelector("#lesson");
  const persist = () => {
    if (!save(l, active)) toast("瀏覽器無法儲存，目前只保留在分頁內。");
  };
  box.innerHTML = `<div class="metric"><strong>學習進度</strong><span id="percent"></span></div>
  <progress max="100" aria-label="觀看進度"></progress>
  <div class="metric"><small id="score"></small><button id="complete"></button></div>
  <button id="suggest"></button>
  <details id="notebook"><summary>時間筆記 <small id="count"></small></summary>
  <small>${typeof key(l, active) === "string" ? "存於這個瀏覽器，共用裝置請在離開前清除。" : "本機影片僅保留至分頁重新整理。"} 不會傳送給 AI。</small>
  <form id="memo"><textarea required maxlength="1200" placeholder="記下觀念、疑問或待複習的例子…" aria-label="筆記內容" rows="3"></textarea>
  <div class="tabs"><button class="primary" id="write">加入時間筆記</button><button type="button" id="cancel" hidden>取消編輯</button></div></form><div id="saved"></div></details>
  <div class="tabs"><button id="export">匯出學習 PDF</button><button id="clearCache">清除分析快取</button><button id="erase">清除本片紀錄</button></div>
  <small id="pdfInfo">包含筆記、進度、最近一次測驗成績與本頁的分析結果。</small>`;
  let edit = null;
  function refresh() {
    const pct = progressOf(s);
    el("progress").hidden = !!l.youtube;
    el("progress").value = pct;
    el("#percent").textContent =
      (s.done ? "已標記完成 · " : "") +
      (l.youtube ? "YouTube 手動紀錄" : "已觀看 " + pct + "%");
    el("#complete").textContent = s.done ? "取消完成" : "標記完成";
    el("#score").textContent = s.score ? "最近測驗 " + s.score : "尚未作答";
    const next = recommend(states, active);
    el("#suggest").textContent =
      "推薦  ·  " +
      next.reason +
      " → " +
      (next.time == null
        ? "寫筆記"
        : lessons[next.i].title + " " + stamp(next.time));
    el("#suggest").onclick = () => {
      if (next.time == null) {
        el("details").open = true;
        el("textarea").focus();
      } else if (next.i === active) jump(next.time);
      else {
        document.querySelector('[data-do="pick:' + next.i + '"]').click();
        if (next.time) jump(next.time);
      }
    };
  }
  let last = 0;
  function sync() {
    if (l.youtube || !Number.isFinite(video.duration)) return;
    s.pos = video.currentTime;
    s.duration = video.duration;
    const ranges = video.played;
    s.ranges = mergedRanges([
      ...s.ranges,
      ...Array.from({ length: ranges.length }, (_, i) => [
        ranges.start(i),
        ranges.end(i),
      ]),
    ]);
    refresh();
    persist();
  }
  video.addEventListener("timeupdate", () => {
    if (video.isConnected && Date.now() - last > 1000) {
      last = Date.now();
      sync();
    }
  });
  video.addEventListener("pause", () => {
    if (video.isConnected) sync();
  });
  video.addEventListener("ended", sync);
  if (!l.youtube) el("#percent").title = "進度只計入實際播放過的區間";
  el("#complete").onclick = () => {
    s.done = !s.done;
    persist();
    refresh();
  };
  el("#clearCache").onclick = () => {
    cache.clear();
    toast("已清除本分頁的分析快取。");
  };
  function reset() {
    edit = null;
    el("textarea").value = "";
    el("#write").textContent = "加入時間筆記";
    el("#cancel").hidden = true;
  }
  el("#cancel").onclick = reset;
  function notes() {
    el("#count").textContent = " · " + s.notes.length + " 則";
    el("#saved").innerHTML = s.notes
      .map(
        ({ t, text }, i) =>
          `<article><p class="aiText">${esc(text)}</p><div class="tabs"><button data-view="${i}">▶ ${stamp(t)}</button><button data-edit="${i}">編輯</button><button data-delete="${i}">刪除</button></div></article>`,
      )
      .join("");
  }
  el("#memo").onsubmit = (e) => {
    e.preventDefault();
    const text = el("textarea").value.trim();
    if (!text) return toast("請先輸入筆記內容。");
    if (edit === null && s.notes.length >= 100)
      return toast("單片最多 100 則筆記，請先匯出並整理。");
    if (edit === null)
      s.notes.push({ t: l.youtube ? l.pos || 0 : video.currentTime, text });
    else s.notes[edit].text = text;
    reset();
    persist();
    notes();
  };
  el("#saved").onclick = (e) => {
    const d = e.target.dataset;
    if (d.view != null) jump(s.notes[d.view].t);
    if (d.edit != null) {
      edit = Number(d.edit);
      el("textarea").value = s.notes[edit].text;
      el("textarea").focus();
      el("#write").textContent = "儲存修改";
      el("#cancel").hidden = false;
    }
    if (d.delete != null && confirm("確定刪除這則筆記？")) {
      s.notes.splice(+d.delete, 1);
      reset();
      notes();
      persist();
    }
  };
  el("#erase").onclick = () => {
    if (!confirm("確定清除本片的筆記、成績與進度？")) return;
    const id = key(l, active);
    if (typeof id === "string")
      try {
        localStorage.removeItem(id);
      } catch {
        return toast("無法清除本機紀錄。");
      }
    memory.delete(id);
    l.pos = 0;
    cache.clear();
    document.querySelector('[data-do="pick:' + active + '"]').click();
  };
  el("#export").onclick = async () => {
    try {
      const { learningPDF } = await import("./exports.js");
      learningPDF(l.title, [
        el("#percent").textContent,
        el("#score").textContent,
        "學習筆記",
        ...s.notes.map((n) => stamp(n.t) + "  " + n.text),
        document.querySelector("#answer")?.innerText || "",
      ]);
    } catch {
      toast("無法匯出 PDF，請確認瀏覽器支援下載。");
    }
  };
  refresh();
  notes();
  return {
    position(t) {
      s.pos = t;
      persist();
      refresh();
    },
    grade(correct, total, review) {
      s.score = correct + " / " + total;
      s.review = review;
      persist();
      refresh();
    },
  };
}

export function exercise(
  output,
  task,
  items,
  sources,
  { esc, stamp, jump, grade },
) {
  const area = document.createElement("section");
  output.append(area);
  const source = (i) =>
    `<button type="button" data-ref="${i}">▶ 回看 ${stamp(sources[i].t)}</button>`;
  area.onclick = (e) => {
    if (e.target.dataset.ref != null) jump(sources[e.target.dataset.ref].t);
  };
  if (task === "map") {
    area.className = "branches";
    area.innerHTML = items
      .map(
        (x) =>
          `<details open><summary>${esc(x.topic)}</summary><ul>${x.points.map((p) => "<li>" + esc(p) + "</li>").join("")}</ul>${source(x.source)}</details>`,
      )
      .join("");
    return;
  }
  area.innerHTML = `<form class="quiz">${items.map((x, i) => `<fieldset><legend>${i + 1}. ${esc(x.question)}</legend>${x.choices.map((choice, j) => `<label><input type="radio" required name="q${i}" value="${j}">${esc(choice)}</label>`).join("")}<div class="why"></div></fieldset>`).join("")}<button class="primary">提交答案</button><p role="status"></p></form>`;
  const form = area.querySelector("form");
  form.onsubmit = (e) => {
    e.preventDefault();
    let correct = 0,
      review = null;
    const data = new FormData(form);
    items.forEach((q, i) => {
      const right = Number(data.get("q" + i)) === q.correct;
      if (right) correct++;
      else review ??= sources[q.source].t;
      form.querySelectorAll(".why")[i].innerHTML =
        `<p>${right ? "答對了" : "正解 · " + esc(q.choices[q.correct])}　${esc(q.why)}</p>${source(q.source)}`;
    });
    grade(correct, items.length, review);
    form.querySelector("[role=status]").textContent =
      "本次得分 " + correct + " / " + items.length;
    form.querySelector(".primary").textContent = "再試一次";
  };
}
