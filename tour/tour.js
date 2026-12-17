import { catalogRead, catalogView, publishing } from "./catalog.js";
import { AnalysisCache, stateFor, studyPanel, exercise } from "./study.js";
const analysisCache = new AnalysisCache();
function releaseClip(){
  const clip=document.querySelector("#movieMaker video");
  if(clip?.src.startsWith("blob:"))URL.revokeObjectURL(clip.src);
}
let study;
import { youtubeId, readCues, chunks, embedUrl } from "./youtube.js";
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
  ["student", "graduation-cap", "學生", "觀看課程、智慧測驗與時間筆記"],
  ["teacher", "book-open", "教師", "上傳教材、匯入 YouTube、製作短片"],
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
  main.innerHTML = `<section class="hero"><div><span class="pill">${icon("sparkles")} 互動體驗 · 免登入</span><h1>從好問題開始，<br><span>看懂每一堂課。</span></h1><p>透過影片、逐字稿與智慧問答，回到真正想理解的那一刻。</p><a class="primary" href="#student">${icon("play")} 開始學習</a><a href="#guides">觀看教學 ${icon("arrow-down")}</a><a href="#catalog">公開課程 ${icon("globe")}</a></div><img src="art.svg" alt=""></section>
<div class="heading"><h2>選擇體驗身分</h2><span>角色操作只在這個分頁生效</span></div><div class="grid">${roles.map(([id, glyph, name, desc], i) => `<a class="role box c${i}" href="#${id}"><i>${icon(glyph)}</i><div><strong>${name}</strong><small>${desc}</small></div>${icon("chevron-right")}</a>`).join("")}</div>${library()}`;
}
function shell(index, body) {
  releaseClip();
  const [, glyph, name] = roles[index];
  main.innerHTML = `<div class="bar"><span>${icon(glyph)} ${name}體驗</span><div>${roles.map(([id, , r], i) => `<a class="${i === index ? "current" : ""}" href="#${id}">${r}</a>`).join("")}</div></div>${body}`;
}
const stamp = (s) =>
  [Math.floor(s / 60), Math.floor(s % 60)]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
let services = {};
function scopePicker() {
  const l = lessons[active];
  if (active < 2) return "";
  const choices = chunks(l.cues);
  const directOption = l.youtube ? '<option value="direct">Gemini 直接分析公開影片（預覽）</option>' : "";
  const captionOptions = choices.map((group, j) => `<option value="${j}">${choices.length === 1 ? "授權字幕 · 全片" : "字幕第 " + (j + 1) + " 段"} · ${stamp(group[0].t)}–${stamp(group.at(-1).t)}</option>`).join("");
  return `<label>分析來源<select id="scope">${captionOptions}${directOption || (!choices.length ? '<option value="">沒有可分析的內容</option>' : '')}</select></label>
  ${choices.length > 1 ? '<small>長字幕依時間分段，結果僅涵蓋所選範圍；可切換其他段落。</small>' : ''}
  <label class="consent"><input type="checkbox" id="include">同意傳送本片公開網址或所選授權字幕給 Gemini</label>`;
}
function notice() {
  const l = lessons[active];
  return `<div class="notice"><strong>${icon("sparkles")} 目前分析：${esc(l.title)}</strong><small>只使用這部影片，不混入其他教材。雲端功能會將問題及所選來源傳給 Google，請勿提供個資或機密。</small>${scopePicker()}</div>`;
}
function sourceStatus(l) {
  if (!l.youtube) return l.cues.length ? "字幕已就緒" : "無可用字幕";
  if (l.cues.length) return l.captionStatus === "official" ? "已取得授權官方字幕" : "已匯入授權字幕";
  return "未取得字幕 · 可嘗試 Gemini 公開影片分析";
}
function showDraft(text) {
  releaseClip();
  const target=$("#draft");
  target.innerHTML=draftEditor(text)+`<section id="movieMaker"><h3>直式重點短片</h3>
    <small>以草稿製作 9:16 動態字幕卡。可選擇自己的配音，未提供時為無聲影片，超出片長的聲音會截斷。</small>
    <label>長度<select id="seconds">${[10,30,60,90].map(n=>`<option value="${n}">${n} 秒</option>`).join("")}</select></label>
    <label>配音（選填）<input type="file" accept="audio/*"></label>
    <button class="primary">製作直式短片</button><small role="status"></small>
    <video hidden controls playsinline></video><a class="primary" hidden download>下載我的短片</a></section>`;
  const maker=$("#movieMaker"),button=maker.querySelector("button");
  $("#seconds").value=$("#duration")?.value||"30";
  async function record(){
    button.disabled=true;
    try{
      const {recordLesson}=await import("./exports.js");
      await recordLesson(maker,lessons[active].title,target.querySelector("textarea").value,Number($("#seconds").value),maker.querySelector("input").files[0]);
    }catch(e){maker.querySelector("[role=status]").textContent=e.message||"製作失敗，請確認瀏覽器及配音格式。";}
    finally{button.disabled=false;button.onclick=record;}
  }
  button.onclick=record;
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
  const current = active, l = lessons[current];
  const data = {task, question, extra:[], scope:"current", video:current < 2 ? current : 2,
    duration: script ? Number($("#duration").value) : 30};
  if (current >= 2) {
    if (!$("#include")?.checked) return toast("請先同意傳送目前影片的分析來源。");
    const mode = $("#scope")?.value;
    if (mode === "direct" && l.youtube) data.youtube = {id:l.youtube, title:l.title};
    else {
      const group = mode !== "" && chunks(l.cues)[Number(mode)];
      if (!group?.length) {
        output.textContent = "目前沒有可分析的字幕，請先補上授權字幕。";
        return;
      }
      data.extra = [{title:l.title, cues:group}];
    }
  }
  const payload=l.courseId?{task,question,duration:data.duration,part:Number($("#scope")?.value)||0,direct:!!data.youtube,consent:true}:data;
  const buttons = box.querySelectorAll("button,input,select");
  if (script) {releaseClip(); $("#draft").replaceChildren();}
  box.ariaBusy = "true";
  buttons.forEach((b) => (b.disabled = true));
  output.textContent = data.youtube ? "Gemini 正在分析本片影音，可能需要 1 分鐘以上…" : "Gemini 正在閱讀本片字幕…";
  try {
    const cacheKey=JSON.stringify([current,l.courseId,l.youtube||l.url,data]);
    const cached=analysisCache.get(cacheKey);
    if(cached&&l.courseId){
      await catalogRead("/"+l.courseId+"?check=1");
      if(!box.isConnected||current!==active)return;
    }
    let result=cached;
    if(!cached){
    const response = await fetch(l.courseId?"/api/tour/catalog/"+l.courseId+"/ai":"/api/tour/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-FocusFlow": "tour" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(data.youtube ? 90000 : 30000),
    });
    result = await response.json();
    if (!box.isConnected || active !== current) return;
    if (!response.ok) {
      output.textContent = result.error || "暫時無法處理，請稍後再試。";
      if (l.youtube) {
        const backup = document.createElement("a");
        backup.href = "#youtube";
        backup.textContent = " 補上授權字幕 →";
        output.append(backup);
      }
      return;
    }
    analysisCache.set(cacheKey,result);
    }
    const sources = result.sources
      .map(
        ({ t, title, text }) =>
          `<article>${action("source:" + current + ":" + t, esc(title) + " · " + stamp(t), "play")}<small>${esc(text)}</small></article>`,
      )
      .join("");
    output.innerHTML = `${question ? '<p class="bubble">' + esc(question) + "</p>" : ""}<strong>Gemini${cached?" · 分頁快取":""} · ${{ quiz:"智慧測驗",map:"心智圖", ask: "本片問答", locate: "片段定位", summary: "影片摘要與重點", analysis: "本片內容分析", script: "短片腳本" }[task]}</strong><small class="evidence">${result.evidence === "youtube-estimate" ? "來源：Gemini 影音分析 · 時間為 AI 估計，請回看片段核對（非原始逐字稿）" : "來源：所選影片字幕 · 時間依原始字幕"}</small><p class="aiText">${script && sources ? "已產生草稿，可在下方編輯與下載。" : esc(result.answer)}</p>${sources || "<small>未找到可核對的字幕段落。</small>"}`;
    if(script && sources)showDraft(result.answer);
    if(task==="quiz"||task==="map"){
      output.querySelectorAll("article").forEach(a=>a.remove());
      exercise(output,task,result.items,result.sources,{esc,stamp,jump,grade:study.grade});
    }
  } catch {
    if(l.courseId){output.textContent="無法確認公開課程狀態或分析結果，請重新查看公開課程清單。";return;}
    output.textContent = data.youtube ? "影音分析連線中斷或逾時。請重試，或匯入授權字幕後進行分析。" : "連線中斷或逾時，請稍後再試。可使用本片字幕搜尋。";
  } finally {
    box.ariaBusy = "false";
    buttons.forEach((b) => (b.disabled = false));
  }
}
function realLine() {
  if (!services.login) return "";
  return `<section class="box phone realLine"><h3>LINE 登入 · 選用</h3>${
    services.linked
      ? `<p role="status">✓ LINE 已登入成功，最長保留一小時。</p>${services.messaging && services.gemini ? "<p>可私訊「課程」查詢最新清單，輸入「選片 編號」、「定位 關鍵字」、「摘要」、「心智圖」、「測驗」、「答案 1」或「提問 主鍵是什麼？」。問題會送至 Gemini，僅使用公開課程，請勿提供個資。</p>" : "<p>官方帳號問答尚未設定完成。</p>"}${action("logout", "解除展示連結", "x")}<details id="myIdentity"><summary>申請課程管理權限</summary><small>只有站方可以授權。請私下交給站方核對，勿公開此識別碼。</small><code></code></details>`
      : '<p>僅連結公開課程，不授予管理權限。離開此頁後，分頁內的練習會重設。</p><a class="primary" href="/tour/line/start">使用 LINE 登入</a>'
  }</section>`;
}
function youtube() {
  shell(
    1,
    `<div class="heading"><h2>YouTube 教材</h2><a href="#teacher">回到課程</a></div>
  <div class="layout"><section class="box">
  <h3>${icon("video")} 匯入影片連結</h3>
  <small>使用官方嵌入播放器。預設只加入目前分頁。匯入後可回到教師頁，由已授權管理者另行發布。</small>
  <form id="ytForm">
  <label>影片網址<input type="url" name="address" required maxlength="2048" placeholder="https://youtu.be/…" autocomplete="off"></label>
  <label>影片名稱（自動辨識，亦可自訂）<input name="title" maxlength="200" placeholder="留空則自動取得 YouTube 標題"></label>
  <label>匯入授權字幕（選填）<input type="file" name="captions" accept=".vtt,.srt,.txt"></label>
  <label>或貼上有時間的逐字稿<textarea rows="5" name="transcript" maxlength="250000" placeholder="00:00 課程介紹&#10;00:08 主鍵與外鍵"></textarea></label>
  <small>限本人或獲授權的教材。支援 UTF-8 的 SRT、VTT、TXT，最多 250 KB、2000 段。沒有字幕仍可播放，也可嘗試 Gemini 直接分析公開影片。</small>
  <p role="alert" id="ytError"></p>
  <button class="primary">${icon("plus")} 加入並觀看</button></form></section>
  <aside class="box"><h3>${icon("captions")} 如何取得字幕？</h3>
  <p>自己的影片可在 YouTube 工作室選「字幕」，開啟影片和語言選單後下載 SRT 或 VTT。</p>
  <p>若影片提供「顯示轉錄稿」，且你有權使用，請保留時間標記並貼上內容。播放器顯示的 CC 不會自動分享給助教。</p>
  <small>想補上或更新字幕？再次匯入相同網址與新字幕即可。系統會自動查詢公開影片標題，以及已獲授權的官方字幕；其他影片請手動匯入，不會擷取受限字幕。</small></aside></div>`,
  );
  const f = $("#ytForm"),
    error = $("#ytError"),
    submit = f.querySelector("button");
  f.captions.onchange = async () => {
    const file = f.captions.files[0];
    if (!file) return;
    error.textContent = "";
    submit.disabled = true;
    try {
      if (
        !/\.(srt|vtt|txt)$/i.test(file.name) ||
        file.size > 250000 ||
        !file.size
      )
        throw Error("請選擇 250 KB 以內的 SRT、VTT 或 TXT。");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (f.captions.files[0] !== file) return;
      readCues(text);
      f.transcript.value = text;
    } catch (e) {
      error.textContent =
        e instanceof TypeError ? "請使用 UTF-8 格式。" : e.message;
      f.captions.value = "";
    } finally {
      submit.disabled = false;
    }
  };
  // When supplementing the selected video, prefill its canonical address.
  if (lessons[active]?.youtube) f.address.value = "https://www.youtube.com/watch?v=" + lessons[active].youtube;
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    try {
      const id = youtubeId(f.address.value);
      if (!id)
        throw Error("請使用有效的 YouTube 影片網址，例如分享連結或 Shorts。");
      const previous = lessons.find((l) => !l.courseId && l.youtube === id);
      const raw = f.transcript.value.trim();
      let cues = raw ? readCues(raw) : previous?.cues || [];
      submit.disabled = true;
      error.textContent = "正在辨識影片標題及可授權字幕…";
      let info = {};
      try {
        const r = await fetch("/api/tour/video/" + id, {headers:{"X-FocusFlow":"tour"},signal:AbortSignal.timeout(23000)});
        if (r.ok) info = await r.json();
      } catch {}
      if (!f.isConnected) return;
      let captionStatus = raw ? "manual" : previous?.captionStatus;
      if (!cues.length && info.captionStatus === "official" && Array.isArray(info.cues) && info.cues.length) {
        cues = info.cues;
        captionStatus = "official";
      }
      const title =
        f.elements.namedItem("title").value.trim() ||
        (previous?.title !== "YouTube · " + id ? previous?.title : "") ||
        info.title ||
        "YouTube · " + id;
      const entry = {
        title,
        cues,
        youtube: id,
        captionStatus,
        desc: "YouTube" + (info.author ? " · " + info.author : "") +
          (cues.length ? " · " + cues.length + " 段字幕" : " · 未取得字幕") +
          (!info.title ? " · 標題辨識未成功，可手動命名" : ""),
      };
      if (previous) {Object.assign(previous, entry); analysisCache.clear();}
      else lessons.push(entry);
      active = lessons.indexOf(previous || entry);
      location.hash = "#student";
      toast(previous ? "已更新影片" : "已加入 YouTube 影片");
    } catch (e) {
      error.textContent = e.message;
    } finally { submit.disabled = false; }
  };
}
function player(l) {
  if (!l.youtube)
    return `<video id="lesson" src="${l.url}" controls playsinline preload="metadata"></video>`;
  return `<iframe title="${esc(l.title)}" id="lesson" src="${embedUrl(l.youtube)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
  <small>若影片限制嵌入或自動播放，請按播放或<a id="external" href="https://www.youtube.com/watch?v=${l.youtube}" target="_blank" rel="noopener">前往 YouTube 觀看 ↗</a></small>`;
}

function student() {
  if (archived)
    return shell(
      0,
      '<section class="box"><h2>課程已封存</h2><a href="#admin">前往管理員體驗恢復課程</a></section>',
    );
  const l = lessons[active];
  l.pos=stateFor(l,active).pos||0;
  shell(
    0,
    `<div class="tabs"><a class="primary" href="#catalog">${icon("globe")} 公開課程</a>${l.youtube&&!l.courseId?'<a href="#teacher">私人教材 · 前往教師頁發布</a>':""}</div><div class="heading"><h2>${l.youtube ? "YouTube 學習工作區" : "資料庫管理"}</h2><a href="#line">${icon("send")} LINE 助教</a></div><div class="layout"><section class="box">
 <div class="tabs">${lessons.map((v, i) => `<button class="${i === active ? "current" : ""}" data-do="pick:${i}">${v.courseId?"公開 "+v.courseId:(i<2?i+1:"私人")}. ${esc(v.title)}</button>`).join("")}</div>
 ${player(l)}<h3>${esc(l.title)}</h3><small>${esc(l.desc)}</small><div class="source-status">${esc(sourceStatus(l))} ${l.youtube ? '<a href="#youtube">補上／更新字幕</a>' : ""}</div>
 <div class="between"><span id="progress"></span>${action("resume", "接續觀看", "history")}</div><section id="study"></section></section>
 <aside class="box"><div class="tabs">${action("captions", "逐字稿", "captions")}${action("ask", "智慧問答", "sparkles")}</div>
 <section id="captions"><input id="search" type="search" aria-label="搜尋逐字稿" placeholder="搜尋這部影片的逐字稿"><div id="cues"></div></section>
 <section id="ask" hidden><h3>${icon("bot")} AI 智慧助教</h3>${services.gemini ? notice() : "<small>本機搜尋 · 以關鍵字擷取原文，未呼叫 Gemini。</small>"}<div class="tabs">${action("question", active < 2 ? (active===0?"什麼是主鍵？":"什麼是外鍵？") : "影片主要在說什麼？", "sparkles")}${services.gemini ? action("ai:summary", "摘要與重點", "book-open") + action("ai:analysis", "分析本片", "captions")+action("ai:quiz","智慧測驗","book-open-check")+action("ai:map","心智圖","layers") : ""}</div><form id="question"><input maxlength="120" required aria-label="課程問題" placeholder="輸入課程問題"><button class="primary">提問</button></form>${services.gemini ? `<div class="tabs">${action("ai:locate", "定位片段", "clock")}${action("local", "本機搜尋", "history")}</div>` : ""}<div id="answer" aria-live="polite"></div><a href="#short" class="script-link">從本片製作教學短片腳本 →</a></section></aside></div>`,
  );
  study=studyPanel({lessons,active,esc,stamp,jump,toast,cache:analysisCache});
  const video = $("#lesson");
  function progress() {
    $("#progress").textContent =
      (l.youtube ? "上次定位　" : "上次位置　") + stamp(l.pos || 0);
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
    if (!l.cues.length) {
      search.disabled = true;
      $("#cues").innerHTML =
        '<p>尚未取得授權字幕。可切換「智慧問答」，使用 Gemini 直接分析公開影片；也可補上字幕以精確搜尋。</p><a href="#youtube">匯入同一網址及字幕</a>';
      return;
    }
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
  panel(l.youtube && services.gemini ? "ask" : "captions");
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
  if (!v) return;
  const l = lessons[active];
  if (l.youtube) {
    l.pos = t;
    study.position(t);
    v.src = embedUrl(l.youtube, t, true);
    $("#external").href =
      "https://www.youtube.com/watch?v=" +
      l.youtube +
      "&t=" +
      Math.floor(t) +
      "s";
    $("#progress").textContent = "上次定位　" + stamp(t);
    $("[data-do=resume]").disabled = false;
  } else {
    v.currentTime = t;
    v.play().catch(() => toast("請按播放器的播放鍵"));
  }
  if (innerWidth < 840) v.scrollIntoView({ block: "center" });
}
function answer(q, courseOnly = false) {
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
      (courseOnly ? i < 2 : i === active) ? v.cues.map((c) => ({
        ...c,
        i,
        score: words.filter((w) => c.text.includes(w)).length,
      })) : [],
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
      .join("") || "<p>目前影片沒有符合的字幕段落；請換個詞或補上字幕。</p>")
  );
}
function teacher() {
  shell(
    1,
    `<div class="heading"><h2>資料庫管理</h2><a href="#short">${icon("sparkles")} AI 教學短片</a></div><div class="layout"><section class="box"><h3>${icon("video")} 上傳教學影片</h3><div class="tabs"><a class="primary" href="#youtube">${icon("plus")} 匯入 YouTube</a><a href="#catalog">公開課程清單</a></div><div id="publishing"></div>
 <small>影片檔只在本機預覽。自訂字幕預設留在分頁，使用雲端助教時可選擇傳送。請使用有授權的教材。</small>
 <form id="upload"><label>影片名稱<input name="title" required maxlength="50" placeholder="例如：資料表設計"></label><label>選擇影片 · MP4 或 WebM，最多 512 MiB<input type="file" name="file" required accept="video/mp4,video/webm"></label>
 <video id="preview" controls playsinline hidden></video>
 <label>繁體中文逐字稿 · 每行使用 分:秒 加上文字<textarea rows="3" name="cues" maxlength="6000" placeholder="00:00 課程介紹" required></textarea></label>
 <button class="primary">${icon("plus")} 加入展示課程</button><p id="error" role="alert"></p></form></section>
 <aside class="box"><h3>課程影片 · ${lessons.length} 部</h3>${lessons.map((v, i) => `<article>${esc(v.title)}<small>${v.cues.length} 段字幕</small>${action("pick:" + i, "學生視角", "eye")}</article>`).join("")}</aside></div>`,
  );
  publishing($("#publishing"),lessons,esc,toast);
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
  const l = lessons[active];
  shell(
    1,
    `<div class="heading"><h2>AI 教學短片</h2><a href="#teacher">回到課程</a></div><div class="layout"><section class="box" id="composer"><h3>從目前影片整理分鏡</h3><label>選擇影片<select id="scriptVideo">${lessons.map((v,i)=>`<option value="${i}" ${i === active ? "selected" : ""}>${esc(v.title)}</option>`).join("")}</select></label>${services.gemini ? `${notice()}<label>短片長度 <select id="duration">${[30, 60, 90].map((s) => `<option value="${s}">${s} 秒</option>`).join("")}</select></label><div class="tabs">${action("ai:script", "生成教學腳本", "sparkles")}</div><div id="scriptStatus" aria-live="polite"></div>` : ""}<p>重新產生會取代目前草稿。沒有字幕時，可嘗試 Gemini 影音分析。</p>${l.cues.length ? action("draft", "本片字幕草稿", "sparkles") : ""}<div id="draft"></div></section>
 <aside class="box"><video id="recap" src="/media/recap.mp4" controls playsinline></video><small>預製範例 · 國語合成配音與逐句字幕，編輯草稿不會改變影片。</small><a class="primary" href="/media/recap.mp4" download>下載示範短片</a></aside></div>`,
  );
  $("#scriptVideo").onchange = (e) => {active = Number(e.target.value); short();};
}
function line(error = "") {
  const errors = {
    state: "登入驗證未保留，可能使用了不同瀏覽器或登入頁面已失效。請在原本的瀏覽器重新登入。",
    expired: "LINE 登入已逾時，請重新掃碼。",
    used: "這次登入已處理過，請重新登入。",
    authorization: "LINE 未完成授權，請重新登入並同意授權。",
    "token-invalid_client": "LINE Login 頻道 ID 或 Channel secret 需要確認。請聯絡平台管理者。",
    "token-unauthorized_client": "LINE Login 頻道授權設定需要確認。請聯絡平台管理者。",
    "token-invalid_grant": "LINE 回傳的登入憑證已失效或設定不符。請重新登入。",
    identity: "LINE 身分驗證未通過。請聯絡平台管理者。",
    busy: "登入人數較多，請稍後重試。",
  };
  const message = error ? (Object.hasOwn(errors, error) ? errors[error] : "LINE 登入暫時未完成，請稍後重試或聯絡平台管理者。") : "";
  const notice = message ? `<section class="box" role="alert"><h3>LINE 登入未完成</h3><p>${esc(message)}</p><small>診斷代碼：${esc(error)}</small></section>` : "";
  shell(
    0,
    `<div class="heading"><h2>LINE 智慧助教</h2><a href="#student">回到課程</a></div>${notice}${realLine()}<section class="box phone"><h3>${icon("bot")} FocusFlow 助教</h3><small>操作模擬 · 不連線至 LINE 或 Gemini，不需真實帳號。</small><div id="chat">${lines.join("")}</div><div class="tabs">${!linked ? action("link", "模擬綁定", "check") : !selected ? action("select", "選課 IM301", "book-open") : action("askline", "主鍵是什麼？", "send") + action("reset", "重新體驗", "history")}</div>${selected ? '<form id="message"><input placeholder="輸入課內問題" aria-label="私訊" maxlength="120" required><button>送出</button></form>' : ""}</section>`,
  );
  if($("#myIdentity"))$("#myIdentity").ontoggle=async e=>{
    const code=e.target.querySelector("code");
    if(!e.target.open){code.textContent="";return;}
    try{code.textContent=(await catalogRead("/identity")).identity;}
    catch{code.textContent="請重新登入。";}
  };
  if (selected)
    $("#message").onsubmit = (e) => {
      e.preventDefault();
      lines.push(answer($("#message input").value, true));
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
// 重新取得公開清單時清除分頁舊教材，私人匯入和本機筆記保持不變。
function libraryPage(){
  const current=lessons[active];
  lessons=lessons.filter(l=>!l.courseId);
  active=Math.max(0,lessons.indexOf(current));
  shell(0,'<div class="heading"><h2>公開課程</h2><a href="#student">返回學習</a></div><section id="catalog" class="box"></section>');
  catalogView($("#catalog"),esc,toast);
}
async function openCourse(id,t){
  if(id<=2){
    active=id-1;
  }else{
    shell(0,'<p role="status" id="loadingCourse">正在同步教材…</p>');
    const loading=$("#loadingCourse");
    try{
      const row=await catalogRead("/"+id);
      if(!loading.isConnected)return;
      const entry={...row,courseId:id,desc:"公開課程 · LINE 選片 "+id};
      const index=lessons.findIndex(l=>l.courseId===id);
      if(index<0)active=lessons.push(entry)-1;
      else {lessons[index]=entry;active=index;}
    }catch(error){
      if(loading.isConnected){
        active=0;
        lessons=lessons.filter(l=>l.courseId!==id);
        loading.innerHTML=esc(error.message)+' <a href="#catalog">查看最新清單</a>';
      }
      return;
    }
  }
  student();
  if(!archived&&t!=null)jump(Number(t));
}
document.addEventListener("visibilitychange",()=>{
  if(!document.hidden&&location.hash==="#catalog"&&$("#catalog")) libraryPage();
});
function render() {
  releaseClip();
  clearPreview();
  if (dialog.open) dialog.close();
  const key = location.hash.slice(1);
  if(key==="student"&&lessons[active]?.courseId)return openCourse(lessons[active].courseId);
  const page = { student, teacher, admin, short, line, youtube,catalog:libraryPage };
  const course=key.match(/^course\/([1-9]\d{0,9})(?:\/(\d{1,6}(?:\.\d{1,3})?))?$/);
  if(course)return openCourse(+course[1],course[2]);
  const play = key.match(/^play\/([01])\/(0|8|16)$/);
  if (play && !archived) {
    active = Number(play[1]);
    student();
    jump(Number(play[2]));
  } else if (key === "line-error" || /^line-error\/[a-z0-9_-]{1,64}$/.test(key)) {
    line(key.split("/")[1] || "unknown");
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
    if (cmd === "source" && +a === active && $("#lesson")) { jump(+t); return; }
    if(lessons[+a]?.courseId){
      const hash="#course/"+lessons[+a].courseId+(cmd==="source"?"/"+t:"");
      if(hash===location.hash)render();else location.hash=hash;
      return;
    }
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
    $("#question input").value = active < 2 ? (active===0?"什麼是主鍵？":"什麼是外鍵？") : "這部影片的主要重點是什麼？";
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
    showDraft(lessons[active].cues.slice(0,6).map(c=>stamp(c.t)+" "+c.text).join("\n"));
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
    lines.push(answer("主鍵是什麼？", true));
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
  fetch("/api/tour/status", {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  })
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
