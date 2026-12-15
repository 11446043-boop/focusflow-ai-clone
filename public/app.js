const $ = (s) => document.querySelector(s);
let token = null,
  user = null,
  player,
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
  if (!r.ok) throw new Error(d.error || "請求失敗，請稍後再試");
  return d;
}
// YouTube 播放、seekTo 時間戳與逐字稿互動由 studio.js 管理。
const icon = (id) =>
  `<svg aria-hidden="true"><use href="/icons.svg#${id}"/></svg>`;
const brand = `<div class="brand"><img src="/mark.svg" width="43" height="43" alt=""><div>FocusFlow AI<small>智慧學習平台</small></div></div>`;
const roles = { student: "學生", teacher: "教師", admin: "管理員" };
const post = (path, data = {}) =>
  api(path, { method: "POST", body: JSON.stringify(data) });
let demo = false,
  formal = false,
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
  const password = type === "password";
  const attrs = password
    ? 'maxlength="128" ' +
      (name === "current" || title === "密碼"
        ? 'autocomplete="current-password"'
        : 'minlength="12" autocomplete="new-password"')
    : name === "code"
      ? 'pattern="[a-zA-Z0-9_\\-]{3,32}"'
      : name === "login"
        ? 'autocomplete="username"'
        : "";
  const input = `<input name="${name}" type="${type}" required value="${esc(value)}" ${attrs}>`;
  return `<label>${title}${password ? `<span class="secret">${input}<button class="tool" type="button" data-reveal aria-label="顯示密碼">${icon("eye")}</button></span>` : input}</label>`;
}
const pw = field("password", "新密碼（12 至 128 個字元）", "password");
const email = field("email", "電子郵件", "email");
const button = (action, title, cls = "") =>
  `<button type="button" class="${cls}" data-go="${action}">${title}</button>`;
function access(mode = "login", message = "") {
  window.scrollTo(0, 0);
  if (mode === "landing") return ux.landing();
  $("#login").className = "gate";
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
    `<section class="intro"><button class="brandhome" data-go="landing" aria-label="返回首頁">${brand}</button><div><span>F O C U S &nbsp; / &nbsp; F L O W</span><h1>專注學習，<br>探索每個關鍵時刻。</h1><p>搜尋影片、向 AI 提問，從引用片段回到課堂。</p></div></section>
 <section class="access"><div><div class="backrow">${button("landing", "← 返回首頁", "plain")}${ux.theme()}</div><h1>${title}</h1><p role="status" id="msg">${esc(message)}</p>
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
  learn: ["history", "進度與紀錄", "回顧個人學習歷程"],
  teach: ["book-open", "課程管理", "建立課程與章節"],
  roster: ["graduation-cap", "修課學生", "管理課程成員"],
  video: ["video", "教材與影片", "新增影片與逐字稿"],
  ai: ["sparkles", "AI 智慧助教", "搜尋片段與影片問答"],
  profile: ["user-round", "個人中心", "管理資料與密碼"],
  users: ["users", "使用者管理", "管理角色與帳號狀態"],
  review: ["shield-check", "教師資格審核", "處理待審教師申請"],
  services: ["activity", "服務設定", "Gemini 與 LINE"],
  audit: ["activity", "操作紀錄", "檢視登入與管理活動"],
};
const future = [];
const homes = {
  student: "學習首頁",
  teacher: "教學儀表板",
  admin: "系統管理儀表板",
};
function menu() {
  if (!formal) return user.role === "student" ? ["ai"] : ["video", "ai"];
  return {
    student: ["courses", "video", "ai", "learn"],
    teacher: ["teach", "roster", "video", "ai"],
    admin: ["teach", "users", "review", "services", "audit", "video", "ai"],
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
  return `<button aria-label="${title}${soon ? " 開發中" : ""}" title="${title}" data-go="${k}" class="${card ? "card" : "nav"} ${!card && k === page ? "selected" : ""}" ${soon ? "disabled" : ""}><i>${icon(glyph)}</i><div>${title}${card ? `<small>${subtitle}</small>` : ""}</div>${soon ? "<em>開發中</em>" : card ? icon("arrow-up-right") : ""}</button>`;
}
function shell() {
  const avatar = `<b class="avatar">${esc(Array.from(user.name)[0])}</b>`;
  $("#login").hidden = true;
  $("#login").replaceChildren();
  $("#shell").hidden = false;
  $("#side").innerHTML =
    brand +
    button("dismiss", "關閉選單", "mobile dismiss") +
    `<small>工作空間</small>` +
    ["home", ...menu()].map((k) => nav(k)).join("") +
    `<div class="bottom">${formal ? nav("profile") : ""}${button("logout", icon("log-out") + "登出", "nav")}</div>`;
  $("header").innerHTML =
    button("menu", icon("menu") + "選單", "mobile") +
    `<button data-collapse aria-label="收合或展開側欄" class="tool collapse">${icon("panel-left")}</button>` +
    `<strong>${page === "home" ? homes[user.role] : items[page][1]}</strong>${ux.theme()}<details><summary>${avatar}<div>${esc(user.name)}<small>${formal ? "" : "示範 · "}${roles[user.role]}</small></div>${icon("chevron-down")}</summary><div class="pop">${formal ? button("profile", "個人中心") : ""}${button("logout", "登出")}</div></details>`;
}
const when = (d) =>
  new Date(d).toLocaleString("zh-TW", {
    timeZone: "Asia/Taipei",
    hour12: false,
  });
async function show(k) {
  $("#notice").hidden = true;
  campus.id = null;
  campus.epoch++;
  studio.close();
  page = k;
  $("#side").classList.remove("open");
  $("#shade").hidden = true;
  shell();
  dock();
  ux.hideSide();
  window.scrollTo(0, 0);
  const area = $("#page");
  $("#app").classList.add("hide");
  area.innerHTML = ux.skeleton;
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
    studio.init();
    return loadList();
  }
  if (k === "learn") return historyPage(area);
  if (k === "services") return servicePage(area);
  if (k === "profile") {
    area.innerHTML = `<div class="grid"><form class="box" data-form="profile"><h2>個人資料</h2><p>${esc(user.email)} · ${esc(user.code)}</p>${field("name", "顯示名稱", "text", user.name)}<button class="primary">儲存變更</button></form><form class="box" data-form="password"><h2>變更密碼</h2>${field("current", "目前密碼", "password") + pw}<button class="primary">更新並登出所有裝置</button></form></div>`;
    if (user.role === "student") {
      const box = tool(
        area,
        "LINE 智慧助教",
        "<button class=solid>取得綁定碼</button><button>解除綁定</button><p></p>",
      );
      box.lastChild.textContent = (await api("/link")).bound
        ? "已綁定，請私訊「課程」選擇教材。"
        : "尚未綁定，請先取得一次性代碼。";
      bind(
        box,
        async (b) =>
          (box.querySelector("p").textContent = (
            await post("/link", { unlink: b === box.children[1] })
          ).message),
      );
    }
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
  if (admin) {
    const all = k === "home" ? (await api("/courses")).list : [];
    if (page === k) ux.adminView(list, k, all);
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
 <h2>教學影片 <em>${list.length} 部</em></h2><div class="box">${list.length ? list.map((v) => button("watch:" + v.id, icon("play") + esc(v.title) + " · " + v.segments + " 個片段", "entry")).join("") : `<div class="empty">${icon("video")}<div><b>尚無教學影片</b><small>${user.role === "student" ? "教師加入影片後，即可搜尋字幕與提問。" : "從「教材與影片」加入第一部 YouTube 影片。"}</small></div></div>`}</div>`;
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
    if (action === "dismiss") {
      ux.hideSide();
      $(".mobile").focus();
      return;
    }
    if (action === "menu") {
      $("main").inert = true;
      $("#side").inert = false;
      $(".dismiss").focus();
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
      if (
        !(await ux.confirmChange(
          "確定要「" + btn.textContent + "」？此帳號將需要重新登入。",
        ))
      )
        return;
      await post("/admin/users/" + id, { action: op });
      await show(page);
      return toast("已更新帳號");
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
  if (e.target.method === "dialog") return;
  e.preventDefault();
  if (!e.target.dataset.form) return;
  const form = e.target,
    mode = form.dataset.form,
    values = Object.fromEntries(new FormData(form));
  const submit = form.querySelector("button.primary");
  if (submit.disabled) return;
  submit.disabled = true;
  submit.classList.add("busy");
  try {
    if (mode === "login" || mode === "admin") {
      await post(mode === "admin" ? "/admin/login" : "/login", values);
      user = await api("/me");
      await enterPlatform();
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
  if (info.restricted) document.body.classList.add("restricted");
  if (info.lab) {
    document.body.classList.add("lab");
    $("#shell main").insertAdjacentHTML(
      "afterbegin",
      info.restricted
        ? '<div class="labbar">受限展示站 · 合成教材 · 操作會儲存，請勿輸入真實個資</div>'
        : '<div class="labbar">隔離展示 · 合成帳號與教材 · 紀錄僅保留至本次服務結束</div>',
    );
  }
  demo = info.enabled;
  if (!formal) return access("landing");
  if (location.hash.startsWith("#reset=")) {
    reset = location.hash.slice(7);
    history.replaceState(null, "", "/");
    return access("reset");
  }
  try {
    user = await api("/me");
  } catch {
    return access("landing");
  }
  await enterPlatform();
})().catch((e) => ux.fault(e.message));
function seek(seconds) {
  player?.seekTo(seconds, true);
  player?.playVideo?.();
}
