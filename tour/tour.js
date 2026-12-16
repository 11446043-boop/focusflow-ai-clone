const $ = (q) => document.querySelector(q),
  main = $("main"),
  dialog = $("dialog");
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const icon = (n) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/icons.svg#${n}"/></svg>`;
const roles = [
  ["student", "graduation-cap", "學生", "觀看課程、搜尋字幕、向助教提問"],
  ["teacher", "book-open", "教師", "上傳教材、預覽字幕、製作短片"],
  ["admin", "shield-check", "管理員", "審核教師資格、管理展示課程"],
];
const guides = [
  [
    "upload",
    "教師上傳影片",
    "教師",
    "video",
    "選擇影片、加入逐字稿，並在學生頁確認播放。",
  ],
  [
    "course",
    "學生觀看課程",
    "學生",
    "book-open",
    "切換影片、閱讀逐字稿與接續觀看。",
  ],
  [
    "ask",
    "AI 智慧問答",
    "學生",
    "sparkles",
    "使用範例問題，從課內字幕找出答案與出處。",
  ],
  [
    "seek",
    "精準時間定位",
    "學生",
    "clock",
    "搜尋字幕詞彙，再按時間標籤跳至影片段落。",
  ],
  [
    "short",
    "AI 教學短片",
    "教師",
    "monitor-play",
    "從教材整理分鏡，播放含配音與字幕的教學短片。",
  ],
  ["line", "LINE 智慧助教", "學生", "send", "模擬綁定、選課、提問和回到影片。"],
];
let lessons = [],
  active = 0,
  archived = false,
  review = "待審核",
  lines = [],
  linked = false,
  selected = false,
  timer;
function theme(dark) {
  document.documentElement.dataset.mode = dark ? "dark" : "light";
  $("#theme").innerHTML = icon(dark ? "sun" : "moon");
  try {
    localStorage.setItem("tour-theme", dark ? "dark" : "light");
  } catch {}
}
try {
  theme(localStorage.getItem("tour-theme") === "dark");
} catch {
  theme(false);
}
$("#theme").onclick = () =>
  theme(document.documentElement.dataset.mode !== "dark");
function toast(s) {
  $("#toast").textContent = s;
  clearTimeout(timer);
  timer = setTimeout(() => ($("#toast").textContent = ""), 3400);
}
function action(key, name, glyph = "arrow-right") {
  return `<button data-do="${key}">${icon(glyph)}${name}</button>`;
}
function library() {
  return `<section id="library"><div class="heading"><h2>操作教學影片</h2><span>6 部影片 · 繁體中文字幕 · 示範本機模式</span></div><div class="grid">${guides.map(([id, title, role, glyph, desc], i) => `<button class="movie c${i}" data-do="watch:${i}"><span class="poster">${icon(glyph)}<em>0${i}　/　${role}</em><b>${icon("play")}</b></span><strong>${title}</strong><small>${desc}</small></button>`).join("")}</div></section>`;
}
function home() {
  main.innerHTML = `<section class="hero"><div><span class="pill">${icon("sparkles")} 互動體驗 · 免登入</span><h1>從好問題開始，<br><span>看懂每一堂課。</span></h1><p>透過影片、逐字稿與智慧問答，回到真正想理解的那一刻。</p><a class="primary" href="#student">${icon("play")} 開始學習</a><a href="#guides">觀看教學 ${icon("arrow-down")}</a></div><img src="art.svg" alt=""></section>
<div class="heading"><h2>選擇體驗身分</h2><span>角色操作只在這個分頁生效</span></div><div class="grid">${roles.map(([id, glyph, name, desc], i) => `<a class="role box c${i}" href="#${id}"><i>${icon(glyph)}</i><div><strong>${name}</strong><small>${desc}</small></div>${icon("chevron-right")}</a>`).join("")}</div>${library()}`;
}
function shell(index, body) {
  const [, glyph, name] = roles[index];
  main.innerHTML = `<div class="bar"><span>${icon(glyph)} ${name}體驗</span><div>${roles.map(([id, , r], i) => `<a class="${i === index ? "current" : ""}" href="#${id}">${r}</a>`).join("")}</div></div>${body}`;
}
const stamp = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
let services = {};
function notice() {
  return `<div class="notice"><strong>${icon("sparkles")} Gemini · 雲端助教</strong><small>使用雲端功能會將問題與公開課程字幕傳給 Google。請勿輸入個資或機密，回答請對照原文。</small>${lessons.length > 2 ? `<label><input type="checkbox" id="include">同意一併傳送本分頁新增的影片名稱與字幕（不含影片檔）</label>` : ""}</div>`;
}
function draftEditor(text) {
  return `<label>分鏡與旁白<textarea rows="10">${esc(text)}</textarea></label>${action("save", "下載草稿", "arrow-down")}`;
}
async function generate(task) {
  const script = task === "script";
  const box = script ? $("#composer") : $("#ask");
  const output = script ? $("#scriptStatus") : $("#answer");
  if (!box || box.ariaBusy === "true") return;
  const question = ["ask", "locate"].includes(task)
    ? $("#question input").value.trim()
    : "";
  if (["ask", "locate"].includes(task) && !question)
    return toast("請先輸入問題或要定位的關鍵字。");
  const extra = $("#include")?.checked
    ? lessons.slice(2).map(({ title, cues }) => ({ title, cues }))
    : [];
  if (task === "analysis" && active >= 2 && !extra.length)
    return toast("分析自訂影片前，請先同意傳送字幕。");
  const data = {
    task,
    question,
    extra,
    video: task === "analysis" ? active : 0,
    duration: script ? Number($("#duration").value) : 30,
  };
  const buttons = box.querySelectorAll("button,input,select");
  box.ariaBusy = "true";
  buttons.forEach((b) => (b.disabled = true));
  output.textContent = "Gemini 正在閱讀字幕…";
  try {
    const response = await fetch("/api/tour/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-FocusFlow": "tour" },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json();
    if (!box.isConnected) return;
    if (!response.ok) {
      output.textContent = result.error || "暫時無法處理，請稍後再試。";
      return;
    }
    const sources = result.sources
      .map(
        ({ i, t, title, text }) =>
          `<article>${action("source:" + i + ":" + t, esc(title) + " · " + stamp(t), "play")}<small>${esc(text)}</small></article>`,
      )
      .join("");
    output.innerHTML = `${question ? '<p class="bubble">' + esc(question) + "</p>" : ""}<strong>Gemini · ${{ ask: "課程問答", locate: "片段定位", summary: "課程摘要", analysis: "本片字幕分析", script: "短片腳本" }[task]}</strong><p class="aiText">${script && sources ? "已產生草稿，可在下方編輯與下載。" : esc(result.answer)}</p>${sources || "<small>未找到可核對的字幕段落。</small>"}`;
    if (script && sources) $("#draft").innerHTML = draftEditor(result.answer);
  } catch {
    output.textContent = "連線中斷或逾時，請稍後再試。仍可使用本機功能。";
  } finally {
    box.ariaBusy = "false";
    buttons.forEach((b) => (b.disabled = false));
  }
}
function realLine() {
  if (!services.login) return "";
  return `<section class="box phone realLine"><h3>LINE 登入 · 選用</h3>${
    services.linked
      ? `<p>已驗證 LINE 身分，最長保留一小時。</p>${services.messaging && services.gemini ? "<p>請私訊官方帳號「提問 主鍵是什麼？」。問題會送至 Gemini，僅使用公開課程，請勿提供個資。</p>" : "<p>官方帳號問答尚未設定完成。</p>"}${action("logout", "解除展示連結", "x")}`
      : '<p>僅連結公開課程，不授予管理權限。離開此頁後，分頁內的練習會重設。</p><a class="primary" href="/tour/line/start">使用 LINE 登入</a>'
  }</section>`;
}
function student() {
  if (archived)
    return shell(
      0,
      '<section class="box"><h2>課程已封存</h2><a href="#admin">前往管理員體驗恢復課程</a></section>',
    );
  const l = lessons[active];
  shell(
    0,
    `<div class="heading"><h2>資料庫管理</h2><a href="#line">${icon("send")} LINE 助教</a></div><div class="layout"><section class="box">
 <div class="tabs">${lessons.map((v, i) => `<button class="${i === active ? "current" : ""}" data-do="pick:${i}">${i + 1}. ${esc(v.title)}</button>`).join("")}</div>
 <video id="lesson" src="${l.url}" controls playsinline preload="metadata"></video><h3>${esc(l.title)}</h3><small>${esc(l.desc)}</small>
 <div class="between"><span id="progress"></span>${action("resume", "接續觀看", "history")}</div></section>
 <aside class="box"><div class="tabs">${action("captions", "逐字稿", "captions")}${action("ask", "智慧問答", "sparkles")}</div>
 <section id="captions"><input id="search" type="search" aria-label="搜尋逐字稿" placeholder="搜尋這部影片的逐字稿"><div id="cues"></div></section>
 <section id="ask" hidden><h3>${icon("bot")} AI 智慧助教</h3>${services.gemini ? notice() + "<small>提問與定位會搜尋跨片字幕，分析僅使用目前影片。</small>" : "<small>本機搜尋 · 以關鍵字擷取原文，未呼叫 Gemini。</small>"}<div class="tabs">${action("question", "什麼是外鍵？", "sparkles")}${services.gemini ? action("ai:summary", "課程摘要", "book-open") + action("ai:analysis", "分析本片", "captions") : ""}</div><form id="question"><input maxlength="120" required aria-label="課程問題" placeholder="輸入課程問題"><button class="primary">提問</button></form>${services.gemini ? `<div class="tabs">${action("ai:locate", "定位片段", "clock")}${action("local", "本機搜尋", "history")}</div>` : ""}<div id="answer" aria-live="polite"></div></section></aside></div>`,
  );
  const video = $("#lesson");
  function progress() {
    $("#progress").textContent = "上次位置　" + stamp(l.pos || 0);
    $("[data-do=resume]").disabled = !l.pos;
  }
  progress();
  video.ontimeupdate = () => {
    if (!video.isConnected) return;
    l.pos = video.currentTime;
    progress();
  };
  const search = $("#search");
  search.oninput = () => {
    const q = search.value.trim();
    $("#cues").innerHTML =
      l.cues
        .filter((c) => c.text.includes(q))
        .map(
          (c) =>
            `<button class="cue" data-do="cue:${c.t}"><b>${stamp(c.t)}</b><span>${
              q
                ? c.text
                    .split(q)
                    .map(esc)
                    .join("<mark>" + esc(q) + "</mark>")
                : esc(c.text)
            }</span></button>`,
        )
        .join("") || "<p>沒有符合的字幕，請換個詞試試。</p>";
  };
  search.oninput();
  panel("captions");
  $("#question").onsubmit = (e) => {
    e.preventDefault();
    if (services.gemini) return generate("ask");
    $("#answer").innerHTML = answer($("#question input").value);
  };
}
function panel(name) {
  for (const k of ["captions", "ask"]) {
    $("#" + k).hidden = name !== k;
    $("[data-do=" + k + "]").classList.toggle("current", name === k);
  }
}
function jump(t) {
  const v = $("#lesson");
  v.currentTime = t;
  v.play().catch(() => toast("請按播放器的播放鍵"));
  if (innerWidth < 840) v.scrollIntoView({ block: "center" });
}
function answer(q) {
  const terms = q.replace(/什麼是|請問|如何|為什麼|[^\p{L}\p{N}]/gu, "");
  if (!terms || archived) return "請輸入已開放課程中的關鍵字。";
  const words = [
    ...new Set(
      terms.length === 1
        ? [terms]
        : Array.from(terms.slice(1), (_, i) => terms.slice(i, i + 2)),
    ),
  ];
  const results = lessons
    .flatMap((v, i) =>
      v.cues.map((c) => ({
        ...c,
        i,
        score: words.filter((w) => c.text.includes(w)).length,
      })),
    )
    .filter((c) => c.score)
    .sort((a, b) => b.score - a.score);
  return (
    `<p class="bubble">${esc(q)}</p>` +
    (results
      .slice(0, 2)
      .map(
        (c) =>
          `<article>${esc(c.text)}${action("source:" + c.i + ":" + c.t, esc(lessons[c.i].title) + " · " + stamp(c.t), "play")}</article>`,
      )
      .join("") || "<p>教材裡找不到相關段落。試試「主鍵」或「學號」。</p>")
  );
}
function teacher() {
  shell(
    1,
    `<div class="heading"><h2>資料庫管理</h2><a href="#short">${icon("sparkles")} AI 教學短片</a></div><div class="layout"><section class="box"><h3>${icon("video")} 上傳教學影片</h3>
 <small>影片檔只在本機預覽。自訂字幕預設留在分頁，使用雲端助教時可選擇傳送。請使用有授權的教材。</small>
 <form id="upload"><label>影片名稱<input name="title" required maxlength="50" placeholder="例如：資料表設計"></label><label>選擇影片 · MP4 或 WebM，最多 512 MiB<input type="file" name="file" required accept="video/mp4,video/webm"></label>
 <video id="preview" controls playsinline hidden></video>
 <label>繁體中文逐字稿 · 每行使用 分:秒 加上文字<textarea rows="3" name="cues" maxlength="6000" placeholder="00:00 課程介紹" required></textarea></label>
 <button class="primary">${icon("plus")} 加入展示課程</button><p id="error" role="alert"></p></form></section>
 <aside class="box"><h3>課程影片 · ${lessons.length} 部</h3>${lessons.map((v, i) => `<article>${esc(v.title)}<small>${v.cues.length} 段字幕</small>${action("pick:" + i, "學生視角", "eye")}</article>`).join("")}</aside></div>`,
  );
  const form = $("#upload"),
    preview = $("#preview"),
    err = $("#error");
  form.file.onchange = () => {
    clearPreview();
    const f = form.file.files[0];
    if (
      !f ||
      !["video/mp4", "video/webm"].includes(f.type) ||
      f.size > 536870912 ||
      !f.size
    ) {
      err.textContent = "請選取 512 MiB 以內的 MP4 或 WebM";
      return;
    }
    err.textContent = "";
    preview.onerror = () => {
      err.textContent = "瀏覽器無法播放這個影片，請更換檔案。";
    };
    preview.src = URL.createObjectURL(f);
    preview.hidden = false;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    const title = form.elements.namedItem("title").value.trim();
    if (
      !title ||
      !preview.videoWidth ||
      !Number.isFinite(preview.duration) ||
      preview.hidden
    ) {
      err.textContent = "請填寫標題並等待影片預覽就緒。";
      return;
    }
    const cues = [];
    for (const row of form.cues.value.trim().split(/\r?\n/)) {
      const m = row.match(/^(\d{1,4}):([0-5]\d)\s+(.+)$/);
      const t = m && Number(m[1]) * 60 + Number(m[2]);
      if (!m || t >= preview.duration || t <= cues.at(-1)?.t || !m[3].trim()) {
        err.textContent =
          "請依時間順序輸入影片範圍內的字幕，例如 00:02 第一章。";
        return;
      }
      cues.push({ t, text: m[3] });
    }
    lessons.push({ title, cues, desc: "這個分頁新增的教材", url: preview.src });
    preview.removeAttribute("src");
    teacher();
    toast("影片已加入，可以切換學生視角。");
  };
}
function clearPreview() {
  const v = $("#preview");
  if (v?.src) {
    URL.revokeObjectURL(v.src);
    v.removeAttribute("src");
    v.load();
    v.hidden = true;
  }
}
function admin() {
  shell(
    2,
    `<div class="heading"><h2>管理員沙盒</h2></div><p>僅操作合成資料，無法接觸正式帳號、服務設定或資料庫。</p>
 <div class="grid">${[
   ["展示課程", 1],
   ["影片總數", lessons.length],
   ["待審教師", Number(review === "待審核")],
 ]
   .map(
     ([label, n]) =>
       `<div class="box"><small>${label}</small><h2>${n}</h2></div>`,
   )
   .join("")}</div>
 <div class="layout"><section class="box"><h3>教師資格審核</h3><article>示範教師申請　·　${review}<div class="tabs">${review === "待審核" ? action("approve", "通過", "check") + action("reject", "退回", "x") : action("pending", "重新模擬", "history")}</div></article></section>
 <section class="box"><h3>課程狀態</h3><article>資料庫管理　·　${archived ? "已封存" : "已發布"}${action("archive", archived ? "恢復課程" : "封存課程", "layers")}</article><small>切換學生視角可確認結果。</small></section></div>`,
  );
}
function short() {
  shell(
    1,
    `<div class="heading"><h2>AI 教學短片</h2><a href="#teacher">回到課程</a></div><div class="layout"><section class="box" id="composer"><h3>從逐字稿整理分鏡</h3>${services.gemini ? `${notice()}<label>短片長度 <select id="duration">${[30, 60, 90].map((s) => `<option value="${s}">${s} 秒</option>`).join("")}</select></label><div class="tabs">${action("ai:script", "生成教學腳本", "sparkles")}</div><div id="scriptStatus" aria-live="polite"></div>` : ""}<p>本機示範可直接整理課程原句。重新產生會取代目前草稿。</p>${action("draft", "整理主鍵與外鍵分鏡", "sparkles")}<div id="draft"></div></section>
 <aside class="box"><video id="recap" src="/media/recap.mp4" controls playsinline></video><small>預製範例 · 國語合成配音與逐句字幕，編輯草稿不會改變影片。</small><a class="primary" href="/media/recap.mp4" download>下載示範短片</a></aside></div>`,
  );
}
function line() {
  shell(
    0,
    `<div class="heading"><h2>LINE 智慧助教</h2><a href="#student">回到課程</a></div>${realLine()}<section class="box phone"><h3>${icon("bot")} FocusFlow 助教</h3><small>操作模擬 · 不連線至 LINE 或 Gemini，不需真實帳號。</small><div id="chat">${lines.join("")}</div><div class="tabs">${!linked ? action("link", "模擬綁定", "check") : !selected ? action("select", "選課 IM301", "book-open") : action("askline", "主鍵是什麼？", "send") + action("reset", "重新體驗", "history")}</div>${selected ? '<form id="message"><input placeholder="輸入課內問題" aria-label="私訊" maxlength="120" required><button>送出</button></form>' : ""}</section>`,
  );
  if (selected)
    $("#message").onsubmit = (e) => {
      e.preventDefault();
      lines.push(answer($("#message input").value));
      line();
    };
  $("#chat").scrollTop = $("#chat").scrollHeight;
}
function watch(i) {
  const [id, title, role, , desc] = guides[i];
  $("#watch").innerHTML =
    `<h2>${title}</h2><video controls playsinline autoplay src="/guides/${id}.mp4"><track kind="captions" srclang="zh-TW" label="繁體中文" src="/guides/${id}.vtt" default></video><p>${desc}</p><a href="#${["teacher", "student", "student", "student", "short", "line"][i]}" class="primary">親自操作 ${icon("arrow-right")}</a>`;
  dialog.showModal();
}
$("#close").onclick = () => dialog.close();
dialog.onclose = () => $("#watch").replaceChildren();
function render() {
  clearPreview();
  if (dialog.open) dialog.close();
  const key = location.hash.slice(1);
  const page = { student, teacher, admin, short, line };
  const play = key.match(/^play\/([01])\/(0|8|16)$/);
  if (play && !archived) {
    active = Number(play[1]);
    student();
    jump(Number(play[2]));
  } else if (key === "line-error") {
    line();
    toast("LINE 登入未完成，請重新連結。");
  } else if (Object.hasOwn(page, key)) page[key]();
  else if (key === "guides") main.innerHTML = library();
  else home();
  main.focus({ preventScroll: true });
  scrollTo(0, 0);
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const [cmd, a, t] = b.dataset.do.split(":");
  if (cmd === "ai") return generate(a);
  if (cmd === "local")
    $("#answer").innerHTML = answer($("#question input").value);
  if (cmd === "logout") {
    b.disabled = true;
    fetch("/tour/line/logout", {
      method: "POST",
      headers: { "X-FocusFlow": "tour" },
    })
      .then((r) => {
        if (!r.ok) throw Error();
        services.linked = false;
        if (b.isConnected) line();
      })
      .catch(() => {
        b.disabled = false;
        toast("無法解除連結，請稍後重試。");
      });
  }
  if (cmd === "watch") watch(+a);
  if (cmd === "pick" || cmd === "source") {
    clearPreview();
    active = +a;
    if (location.hash !== "#student") {
      history.pushState(null, "", "#student");
      scrollTo(0, 0);
    }
    student();
    if (cmd === "source") jump(+t);
  }
  if (cmd === "captions" || cmd === "ask") panel(cmd);
  if (cmd === "question") {
    $("#question input").value = "什麼是外鍵？";
    $("#question").requestSubmit();
  }
  if (cmd === "resume") jump(lessons[active].pos || 0);
  if (cmd === "cue") jump(+a);
  if (cmd === "archive") {
    archived = !archived;
    admin();
    toast(archived ? "已封存展示課程" : "已恢復展示課程");
  }
  if (["pending", "approve", "reject"].includes(cmd)) {
    review = { pending: "待審核", approve: "已通過", reject: "已退回" }[cmd];
    admin();
  }
  if (cmd === "draft") {
    const status = $("#scriptStatus");
    if (status) status.replaceChildren();
    $("#draft").innerHTML =
      `<label>逐句旁白<textarea rows="5" maxlength="280">${esc(
        lessons
          .slice(0, 2)
          .map((l) => l.cues[0].text)
          .join("\n"),
      )}</textarea></label>${action("save", "下載草稿", "arrow-down")}`;
  }
  if (cmd === "save") {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([$("#draft textarea").value], {
        type: "text/plain;charset=utf-8",
      }),
    );
    link.download = "教學短片.txt";
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 3000);
  }
  if (cmd === "link") {
    linked = true;
    lines.push("<article>已模擬綁定。請選擇課程。</article>");
    line();
  }
  if (cmd === "select") {
    selected = true;
    lines.push("<article>已選擇 IM301 資料庫管理</article>");
    line();
  }
  if (cmd === "askline") {
    lines.push(answer("主鍵是什麼？"));
    line();
  }
  if (cmd === "reset") {
    selected = linked = false;
    lines = [];
    line();
  }
});
Promise.all([
  fetch("/lessons.json").then((r) => r.json()),
  fetch("/api/tour/status", { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => ({})),
])
  .then(([data, status]) => {
    services = status;
    return data;
  })
  .then((data) => {
    lessons = data.map(([title, desc, ...rows], i) => ({
      title,
      desc,
      url: "/lesson" + i + ".mp4",
      cues: rows.map((text, j) => ({ t: j * 8, text })),
    }));
    window.onhashchange = render;
    render();
  })
  .catch(() => {
    main.innerHTML = "<p>無法載入展示教材，請確認網路後重新整理。</p>";
  });
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/sw.js").catch(() => {});
