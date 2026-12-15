const $ = (s) => document.querySelector(s);
let token = null,
  user = null,
  player,
  ytReady = false,
  curId = null;
const esc = (s) =>
  String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const fmt = (s) => {
  s = Math.floor(s);
  const p = (n) => String(n).padStart(2, "0"),
    h = Math.floor(s / 3600);
  return (h ? h + ":" : "") + p(Math.floor((s % 3600) / 60)) + ":" + p(s % 60);
};
async function api(p, o = {}) {
  if (formal && p.startsWith("/videos") && campus.id)
    p += (p.includes("?") ? "&" : "?") + "course=" + campus.id;
  const r = await fetch("/api" + p, {
    ...o,
    headers: {
      "X-FocusFlow": "1",
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && user) {
    location.reload();
  }
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
}
window.onYouTubeIframeAPIReady = () => {
  ytReady = true;
  if (curId) loadPlayer(curId);
};
function loadPlayer(id) {
  if (!ytReady) {
    return;
  }
  if (player && player.loadVideoById) {
    player.cueVideoById(id);
  } else {
    player = new YT.Player("player", {
      videoId: id,
      width: "100%",
      height: "100%",
    });
  }
}
function seek(t) {
  if (player && player.seekTo) {
    player.seekTo(t, true);
    player.playVideo();
  }
}
function hits(list) {
  return (
    list
      .map(
        (r) =>
          `<div class="hit" data-time="${r.start}" data-video="${esc(r.video || curId)}">${r.title ? esc(r.title) + " · " : ""}<span class="t">▶ ${fmt(r.start)}–${fmt(r.end)}</span> <span class="sm">相關度 ${r.score}</span><div>${esc(r.text)}</div></div>`,
      )
      .join("") || '<div class="sm">沒有結果</div>'
  );
}
async function loadList(sel) {
  const source = campus.id;
  const list = await api("/videos");
  if (source !== campus.id) return;
  const s = $("#vsel");
  s.innerHTML = list.length
    ? list
        .map(
          (v) =>
            `<option value="${v.id}">${esc(v.title)}（${v.segments} 段）</option>`,
        )
        .join("")
    : '<option value="">尚無影片，請教師先新增</option>';
  if (sel) s.value = sel;
  pick();
}
function pick() {
  curId = $("#vsel").value || null;
  $("#sres").innerHTML = $("#ares").innerHTML = $("#answer").textContent = "";
  if (curId) loadPlayer(curId);
  updateTranscript();
}
async function updateTranscript() {
  const id = curId,
    cid = campus.id,
    box = $("#transcript");
  box.textContent = "";
  if (!id) return;
  try {
    const v = await api("/videos/" + id);
    if (id !== curId || cid !== campus.id) return;
    box.innerHTML = v.segments
      .map(
        (s) =>
          `<button type="button" class="hit line" data-time="${s.start}" data-video="${esc(v.id)}"><span class="t">${fmt(s.start)}</span> ${esc(s.text)}</button>`,
      )
      .join("");
  } catch (e) {
    if (id === curId && cid === campus.id) box.textContent = e.message;
  }
}
$("#vsel").onchange = pick;
$("#addBtn").onclick = async () => {
  const cid = campus.id;
  $("#addMsg").textContent = "處理中，請稍候…";
  try {
    const d = await api("/videos", {
      method: "POST",
      body: JSON.stringify({
        url: $("#ytUrl").value,
        transcript: $("#manual").value,
        chapter: $("#chapterPick").value,
      }),
    });
    if (campus.id !== cid) return;
    $("#addMsg").textContent =
      `完成：${d.segments} 段，${d.semantic ? "已建立語意索引" : "僅關鍵字搜尋（語意索引未啟用）"}`;
    await loadList(d.id);
  } catch (e) {
    $("#addMsg").textContent = e.message;
  }
};
$("#sBtn").onclick = async () => {
  const id = curId,
    cid = campus.id,
    route =
      cid && $("#scope").value === "course"
        ? "/courses/" + cid
        : "/videos/" + id;
  if (!id) return;
  try {
    const d = await api(
      `${route}/search?q=` + encodeURIComponent($("#q").value),
    );
    if (curId === id && campus.id === cid)
      $("#sres").innerHTML = hits(d.results);
  } catch (e) {
    if (curId === id && campus.id === cid) $("#sres").textContent = e.message;
  }
};
$("#aBtn").onclick = async () => {
  const id = curId,
    cid = campus.id,
    route =
      cid && $("#scope").value === "course"
        ? "/courses/" + cid
        : "/videos/" + id;
  if (!id) return;
  $("#answer").textContent = "思考中…";
  $("#ares").innerHTML = "";
  try {
    const d = await api(`${route}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: $("#ask").value }),
    });
    if (curId !== id || campus.id !== cid) return;
    $("#answer").textContent = d.answer;
    $("#ares").innerHTML =
      "<div class='sm' style='margin-top:8px'>引用片段（點擊回放）</div>" +
      hits(d.sources);
  } catch (e) {
    if (curId === id && campus.id === cid) $("#answer").textContent = e.message;
  }
};
document.addEventListener("click", (event) => {
  const hit = event.target.closest(".hit");
  if (hit) {
    const v = hit.dataset.video,
      t = Number(hit.dataset.time);
    if (v !== curId && [...$("#vsel").options].some((o) => o.value === v)) {
      $("#vsel").value = curId = v;
      updateTranscript();
      if (player?.loadVideoById) player.loadVideoById(v, t);
      else loadPlayer(v);
    } else if (v === curId) seek(t);
  }
});
const icon = (id) =>
  `<svg aria-hidden="true"><use href="/icons.svg#${id}"/></svg>`;
const brand = `<div class="brand"><i>${icon("layers")}</i><div>FocusFlow AI<small>智慧學習平台</small></div></div>`;
const roles = { student: "學生", teacher: "教師", admin: "管理員" };
const post = (path, data = {}) =>
  api(path, { method: "POST", body: JSON.stringify(data) });
let formal = false,
  reset = "",
  page = "home",
  timer;
function toast(message) {
  clearTimeout(timer);
  $("#notice").textContent = message;
  $("#notice").hidden = false;
  timer = setTimeout(() => ($("#notice").hidden = true), 4500);
}
function field(name, title, type = "text", value = "") {
  return `<label>${title}<input name="${name}" type="${type}" required value="${esc(value)}" ${type === "password" ? 'maxlength="128" autocomplete="' + (name === "current" || title === "密碼" ? "current-password" : "new-password") + '"' : ""}></label>`;
}
const pw = field("password", "新密碼（12 至 128 個字元）", "password");
const email = field("email", "電子郵件", "email");
const button = (action, title, cls = "") =>
  `<button type="button" class="${cls}" data-go="${action}">${title}</button>`;
function access(mode = "login", message = "") {
  const signup = mode === "register",
    admin = mode === "admin",
    login = mode === "login" || admin;
  const title = {
    register: "建立帳號",
    forgot: "忘記密碼",
    reset: "設定新密碼",
    login: "歡迎回來",
    admin: "管理員登入",
    demo: "示範登入",
    off: "登入尚未開放",
  }[mode];
  const inputs = login
    ? field(
        "login",
        admin ? "管理員編號或電子郵件" : "學號、教師編號或電子郵件",
      ) + field("password", "密碼", "password")
    : signup
      ? `<label>帳號類型<select name="role"><option value="student">學生註冊</option><option value="teacher">教師申請（須審核）</option></select></label>` +
        field("name", "顯示名稱") +
        field("code", "學號或教師編號（3 至 32 碼）") +
        email +
        pw
      : mode === "forgot"
        ? email
        : pw;
  $("#login").innerHTML =
    `<section class="intro">${brand}<div><span>F O C U S &nbsp; / &nbsp; F L O W</span><h1>專注學習，<br>探索每個關鍵時刻。</h1><p>搜尋影片、向 AI 提問，從引用片段回到課堂。</p></div></section>
 <section class="access"><div><h1>${title}</h1><p role="status" id="msg">${esc(message)}</p>
 ${
   mode === "off"
     ? "請先設定 PostgreSQL 或啟用私人示範模式。"
     : mode === "demo"
       ? Object.entries(roles)
           .map(([r, v]) => button("demo-" + r, v + "示範帳號", "primary"))
           .join("")
       : `
 <form data-form="${mode}">${inputs}${login ? button("forgot", "忘記密碼？", "link") : ""}<button class="primary">${login ? "登入" : signup ? "送出註冊／申請" : mode === "forgot" ? "寄送重設連結" : "更新密碼"} ${icon("arrow-right")}</button></form>
 <div class="links">${mode === "login" ? button("register", "註冊或申請教師帳號") + button("admin", "管理員登入") : button("login", "返回一般登入")}</div>`
 }</div></section>`;
}
const items = {
  home: ["house", "首頁"],
  courses: ["book-open", "我的課程", "依課程整理教材"],
  learn: ["history", "學習紀錄", "回顧個人學習歷程"],
  teach: ["book-open", "課程管理", "建立課程與章節"],
  roster: ["graduation-cap", "修課學生", "管理課程成員"],
  video: ["video", "教材與影片", "新增影片與逐字稿"],
  ai: ["sparkles", "AI 智慧助教", "搜尋片段與影片問答"],
  profile: ["user-round", "個人中心", "管理資料與密碼"],
  users: ["users", "使用者管理", "管理角色與帳號狀態"],
  review: ["shield-check", "教師資格審核", "處理待審教師申請"],
  audit: ["activity", "操作紀錄", "檢視登入與管理活動"],
};
const future = ["learn"];
const homes = {
  student: "學習首頁",
  teacher: "教學儀表板",
  admin: "系統管理儀表板",
};
function menu() {
  if (!formal) return user.role === "student" ? ["ai"] : ["video", "ai"];
  return {
    student: ["courses", "ai", "learn"],
    teacher: ["teach", "roster", "video", "ai"],
    admin: ["teach", "users", "review", "audit", "video", "ai"],
  }[user.role];
}
function nav(k, card = false) {
  const [glyph, label, subtitle] = items[k],
    soon = future.includes(k);
  const title =
    k === "home"
      ? homes[user.role]
      : k === "ai" && user.role === "teacher"
        ? "AI 教學工具"
        : label;
  return `<button data-go="${k}" class="${card ? "card" : "nav"} ${!card && k === page ? "selected" : ""}" ${soon ? "disabled" : ""}><i>${icon(glyph)}</i><div>${title}${card ? `<small>${subtitle}</small>` : ""}</div>${soon ? "<em>開發中</em>" : card ? icon("arrow-up-right") : ""}</button>`;
}
function shell() {
  const avatar = `<b class="avatar">${esc(Array.from(user.name)[0])}</b>`;
  $("#login").hidden = true;
  $("#login").replaceChildren();
  $("#shell").hidden = false;
  $("#side").innerHTML =
    brand +
    `<small>工作空間</small>` +
    ["home", ...menu()].map((k) => nav(k)).join("") +
    `<div class="bottom">${formal ? nav("profile") : ""}${button("logout", icon("log-out") + "登出", "nav")}</div>`;
  $("header").innerHTML =
    button("menu", icon("menu") + "選單", "mobile") +
    `<strong>${page === "home" ? homes[user.role] : items[page][1]}</strong><details><summary>${avatar}<div>${esc(user.name)}<small>${formal ? "" : "示範 · "}${roles[user.role]}</small></div>${icon("chevron-down")}</summary><div class="pop">${formal ? button("profile", "個人中心") : ""}${button("logout", "登出")}</div></details>`;
}
const when = (d) =>
  new Date(d).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
function rows(users) {
  return (
    users
      .map((u) => {
        const controls =
          u.role === "admin"
            ? []
            : [
                ...(u.review === "pending"
                  ? ["approve", "reject"]
                  : [u.role === "teacher" ? "student" : "teacher"]),
                u.active ? "disable" : "enable",
              ];
        return `<div class="entry"><b class="avatar">${esc(Array.from(u.name)[0])}</b><div class="grow"><b>${esc(u.name)} · ${esc(u.code)}</b><small>${esc(u.email)}</small></div><span>${!u.active ? "已停用" : u.review === "pending" ? "教師待審" : u.review === "rejected" ? "申請退回" : roles[u.role]}</span><div>${controls.map((a) => button("op:" + a + ":" + u.id, { approve: "核准", reject: "退回", student: "改為學生", teacher: "授予教師資格", disable: "停用", enable: "啟用" }[a], "minor")).join("")}</div></div>`;
      })
      .join("") || "<p>目前沒有待審核的申請。</p>"
  );
}
async function show(k) {
  campus.id = null;
  campus.epoch++;
  player?.pauseVideo?.();
  page = k;
  $("#side").classList.remove("open");
  $("#shade").hidden = true;
  shell();
  const area = $("#page");
  $("#app").classList.add("hide");
  area.innerHTML = '<p class="busy">載入中…</p>';
  if (
    formal &&
    (["courses", "teach", "roster", "video", "ai"].includes(k) ||
      (k === "home" && user.role !== "admin"))
  )
    return campus.start(k);
  if (["video", "ai"].includes(k)) {
    area.innerHTML = "";
    $("#app").classList.remove("hide");
    $("#adminBox").classList.toggle(
      "hide",
      user.role === "student" || k === "ai",
    );
    if (!document.querySelector("script[data-yt]")) {
      const script = document.createElement("script");
      script.dataset.yt = "1";
      script.src = "https://www.youtube.com/iframe_api";
      document.body.append(script);
    }
    return loadList();
  }
  if (k === "profile") {
    area.innerHTML = `<div class="grid"><form class="box" data-form="profile"><h2>個人資料</h2><p>${esc(user.email)} · ${esc(user.code)}</p>${field("name", "顯示名稱", "text", user.name)}<button class="primary">儲存變更</button></form><form class="box" data-form="password"><h2>變更密碼</h2>${field("current", "目前密碼", "password") + pw}<button class="primary">更新並登出所有裝置</button></form></div>`;
    return;
  }
  if (k === "audit") {
    const log = await api("/admin/audit");
    if (page === k)
      area.innerHTML =
        '<div class="box"><h2>最近 100 筆操作 · 台灣時間</h2>' +
        log
          .map(
            (r) =>
              `<div class="entry"><span>${when(r.happened)}</span><b>${esc(r.action)}</b><span>${esc(r.actor || "未登入")}${r.target ? " → " + esc(r.target) : ""}</span></div>`,
          )
          .join("") +
        "</div>";
    return;
  }
  const admin = formal && user.role === "admin";
  const list = await api(admin ? "/admin/users" : "/videos");
  if (page !== k) return;
  const pending = list.filter((u) => u.review === "pending");
  if (k === "users" || k === "review") {
    area.innerHTML =
      '<div class="box">' + rows(k === "review" ? pending : list) + "</div>";
    return;
  }
  const first = menu()[0];
  const intro = {
    student: "選擇一部教學影片，從問題開始探索。",
    teacher: "整理影片與逐字稿，讓教材更容易搜尋。",
    admin: "檢視平台帳號，管理教師資格與存取權限。",
  };
  const status =
    user.review === "pending"
      ? "教師申請審核中，目前使用學生權限。"
      : user.review === "rejected"
        ? "教師申請已退回，請聯絡管理員。"
        : "";
  area.innerHTML = `<section class="hero"><span>${icon("sparkles")} ${formal ? roles[user.role] + "工作空間" : "私人示範模式"}</span><h1>你好，${esc(user.name)}</h1><p>${status || intro[user.role]}</p>${button(first, items[first][1] + icon("arrow-right"), "cta")}</section>
 <h2>快速入口</h2><div class="cards">${menu()
   .slice(0, user.role === "teacher" ? 4 : 3)
   .map((m) => nav(m, true))
   .join("")}</div>
 ${admin ? `<h2>教師申請 <em>${pending.length} 筆待審</em></h2><div class="box">${rows(pending.slice(0, 3))}</div>` : `<h2>教學影片 <em>${list.length} 部</em></h2><div class="box">${list.length ? list.map((v) => button("watch:" + v.id, icon("play") + esc(v.title) + " · " + v.segments + " 個片段", "entry")).join("") : `<div class="empty">${icon("video")}<div><b>尚無教學影片</b><small>${user.role === "student" ? "教師加入影片後，即可搜尋字幕與提問。" : "從「教材與影片」加入第一部 YouTube 影片。"}</small></div></div>`}</div>`}`;
}
document.addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-go]");
  if (e.target.id === "shade") {
    $("#side").classList.remove("open");
    $("#shade").hidden = true;
  }
  if (!btn) return;
  const [action, op, id] = btn.dataset.go.split(":");
  try {
    if (action === "menu") {
      $("#side").classList.add("open");
      $("#shade").hidden = false;
      return;
    }
    if (action === "logout") {
      if (formal) await post("/logout");
      location.reload();
      return;
    }
    if (action.startsWith("demo-")) {
      const result = await post("/demo-login", { role: action.slice(5) });
      token = result.token;
      user = result.user;
      return await show("home");
    }
    if (!user) return access(action);
    if (action === "op") {
      if (!confirm("確定要「" + btn.textContent + "」？此帳號將需要重新登入。"))
        return;
      await post("/admin/users/" + id, { action: op });
      toast("已更新帳號");
      return await show(page);
    }
    if (action === "watch") {
      await show("ai");
      $("#vsel").value = op;
      pick();
      return;
    }
    await show(action);
  } catch (err) {
    toast(err.message);
  }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!e.target.dataset.form) return;
  const form = e.target,
    mode = form.dataset.form,
    values = Object.fromEntries(new FormData(form));
  const submit = form.querySelector("button.primary");
  submit.disabled = true;
  submit.classList.add("busy");
  try {
    if (mode === "login" || mode === "admin") {
      await post(mode === "admin" ? "/admin/login" : "/login", values);
      user = await api("/me");
      await show("home");
    } else {
      await post(
        "/" + mode,
        mode === "reset" ? { ...values, token: reset } : values,
      );
      if (mode === "profile") {
        user = await api("/me");
        await show("profile");
        toast("個人資料已更新");
        return;
      }
      if (mode === "password") {
        location.reload();
        return;
      }
      if (mode === "reset") {
        reset = "";
        access("login", "密碼已更新，請重新登入。");
        return;
      } else
        access(
          "login",
          mode === "forgot"
            ? "若帳號存在，將寄送重設密碼連結。"
            : values.role === "teacher"
              ? "申請已送出，審核前可使用學生權限。"
              : "註冊成功，請登入。",
        );
    }
  } catch (err) {
    toast(err.message);
  } finally {
    submit.disabled = false;
    submit.classList.remove("busy");
  }
});
(async () => {
  const info = await api("/demo-users");
  formal = info.formal;
  if (!formal) return access(info.enabled ? "demo" : "off");
  if (location.hash.startsWith("#reset=")) {
    reset = location.hash.slice(7);
    history.replaceState(null, "", "/");
    return access("reset");
  }
  try {
    user = await api("/me");
  } catch {
    return access();
  }
  await show("home");
})().catch((e) => toast(e.message));
