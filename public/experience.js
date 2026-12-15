const ux = (() => {
  const root = document.documentElement;
  const theme = () =>
    '<button type="button" data-theme-toggle class="tool" aria-label="切換深淺色模式">' +
    icon(root.dataset.theme === "dark" ? "sun" : "moon") +
    "</button>";
  const skeleton =
    '<div class="skeleton" role="status" aria-label="載入中"><span></span><span></span><span></span></div>';
  function landing() {
    const start = document.body.classList.contains("restricted")
      ? "login"
      : formal
        ? "register"
        : demo
          ? "demo"
          : "off";
    $("#login").className = "landing";
    $("#login").innerHTML = `<div class="mast">
 <nav class="wrap" aria-label="首頁導覽">${brand}<div id="publicnav"><a href="#features">平台功能</a><a href="#scenes">使用情境</a><a href="#assistant">AI 智慧助教</a></div><div class="actions">${theme()}${button(formal ? "login" : start, formal ? "登入" : "示範入口", "signin")}${formal ? button("register", "建立帳號", "smallcta") : ""}<button class="hamb tool" aria-controls="publicnav" aria-expanded="false" aria-label="網站選單">${icon("menu")}</button></div></nav>
 <section class="wrap lead"><div><div class="kicker">${icon("sparkles")} AI 智慧學習平台</div>
 <h1>把每一次提問，<br>帶回<span>關鍵片段。</span></h1>
 <p>從一整堂課裡找到你想懂的那一刻。搜尋逐字稿、向 AI 提問，點一下時間戳就能回到老師講解的地方。</p>
 <div class="actions">${button(start, "開始學習" + icon("arrow-right"), "maincta")}<a href="#features">探索功能 ${icon("arrow-down")}</a></div></div>
 <div class="art"><img src="/atlas.svg" alt="展開的書本上浮現影片播放鍵與光軌"><span>${icon("captions")} 逐字稿搜尋</span><span>${icon("sparkles")} AI 智慧助教</span></div></section></div>
 <div class="wrap lower"><section id="features"><small>平台功能</small><h2>從找到答案，到理解課程</h2><div class="triplet">${[
   [
     "sparkles",
     "AI 智慧助教",
     "針對一部影片或整門課提問，順著附有來源的片段重看講解。",
   ],
   [
     "search",
     "影片智慧搜尋",
     "輸入概念或關鍵字，從逐字稿找到相關段落，直接跳到對應秒數。",
   ],
   [
     "layers",
     "課程管理",
     "從章節、公告到修課名單，把每門課的教材與成員整理在一起。",
   ],
 ]
   .map(
     ([ic, title, body]) =>
       `<article><i>${icon(ic)}</i><h3>${title}</h3><p>${body}</p></article>`,
   )
   .join("")}</div></section>
 <section id="assistant"><div class="diagram" aria-label="問答流程示意"><span>${icon("search")} 找到課堂關鍵字</span><span>${icon("bot")} 依授權教材整理回答</span><span>${icon("play")} 點擊引用回到影片</span></div><div><small>AI 智慧助教</small><h2>讓回答有跡可循</h2><p>助教只會檢索你有權閱讀的教材。開啟 Gemini 後可產生回答，未設定時則顯示關鍵字命中的原文，方便逐段核對。</p></div></section>
 <section id="scenes"><small>使用情境</small><h2>教與學，都從課程出發</h2><div class="duo"><article><h3>${icon("graduation-cap")} 學生課後複習</h3><p>用邀請碼加入課程，在考前重看不熟悉的觀念，從公告掌握最新安排。</p></article>
 <article><h3>${icon("book-open")} 教師備課與授課</h3><p>建立課程、指派教學影片與逐字稿，審核學生的加入申請。</p></article></div></section>
 <footer>${brand}${button(formal ? "login" : start, "進入平台" + icon("arrow-right"), "solid")}</footer></div>`;
    $(".hamb").onclick = (e) =>
      e.currentTarget.setAttribute(
        "aria-expanded",
        $("#publicnav").classList.toggle("expanded"),
      );
    $("#publicnav").onclick = () => {
      $("#publicnav").classList.remove("expanded");
      $(".hamb").setAttribute("aria-expanded", "false");
    };
    if (
      "IntersectionObserver" in window &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const observer = new IntersectionObserver((entries) =>
        entries
          .filter((e) => e.isIntersecting)
          .forEach((e) => {
            e.target.classList.add("seen");
            observer.unobserve(e.target);
          }),
      );
      document
        .querySelectorAll(".lower section")
        .forEach((s) => observer.observe(s));
    }
  }
  function fault(message) {
    const el = user ? $("#page") : $("#login");
    el.classList.remove("landing");
    el.innerHTML = `<section class="fault"><img src="/mark.svg" width="60" alt=""><h1>暫時無法載入</h1><p>${esc(message)}</p><a href="/">重新載入首頁</a></section>`;
  }
  async function confirmChange(message) {
    const box = $("#verify");
    if (box.open) return false;
    box.innerHTML = `<form method="dialog"><h2>確認操作</h2><p>${esc(message)}</p><div class="actions"><button value="no" autofocus>取消</button><button value="yes" class="solid">確認變更</button></div></form>`;
    box.returnValue = "no";
    box.showModal();
    return new Promise(
      (resolve) => (box.onclose = () => resolve(box.returnValue === "yes")),
    );
  }
  function adminView(list, k, courses) {
    const host = $("#page"),
      pending = list.filter((u) => u.review === "pending");
    const table = k === "review" ? pending : list;
    const stats = [
      ["users", "使用者", list.length],
      [
        "graduation-cap",
        "在職教師",
        list.filter((u) => u.role === "teacher" && u.active).length,
      ],
      ["shield-check", "待審教師", pending.length],
      ["layers", "全站課程", courses.length],
    ];
    host.innerHTML = `<section class="camp management">${k === "home" ? `<h1>平台總覽</h1><p>管理帳號、課程及教師資格。</p><div class="metrics">${stats.map(([ic, l, v]) => `<div><i>${icon(ic)}</i><div><small>${l}</small><b>${v}</b></div></div>`).join("")}</div><div class="cards">${["users", "review", "teach", "audit"].map((k) => nav(k, true)).join("")}</div>` : ""}
 <h2>${k === "home" ? "帳號一覽" : items[k][1]}</h2>
 <div class="box"><div class="tools"><input placeholder="搜尋姓名、編號或電子郵件" id="userSearch" aria-label="搜尋帳號"><select id="roleSearch" aria-label="帳號篩選"><option value="">所有帳號</option><option value="student">學生</option><option value="teacher">教師</option><option value="admin">管理員</option><option value="pending">待審核</option><option value="inactive">已停用</option></select></div><div id="accounts"></div></div></section>`;
    const filter = () => {
      const q = $("#userSearch").value.trim().toLowerCase(),
        role = $("#roleSearch").value;
      const found = table.filter(
        (u) =>
          [u.name, u.code, u.email].join(" ").toLowerCase().includes(q) &&
          (!role ||
            role === u.role ||
            role === u.review ||
            (role === "inactive" && !u.active)),
      );
      $("#accounts").innerHTML = found.length
        ? `<table><thead><tr><th>使用者</th><th>角色</th><th>狀態</th><th>操作</th></tr></thead><tbody>${found
            .map((u) => {
              const actions =
                u.role === "admin"
                  ? []
                  : [
                      ...(u.review === "pending"
                        ? ["approve", "reject"]
                        : [u.role === "teacher" ? "student" : "teacher"]),
                      u.active ? "disable" : "enable",
                    ];
              return `<tr><td><div class="person"><b class="avatar">${esc(Array.from(u.name)[0])}</b><div>${esc(u.name)} · ${esc(u.code)}<small>${esc(u.email)}</small></div></div></td><td>${roles[u.role]}</td><td><em class="flag ${u.active && u.review !== "pending" ? "live" : ""}">${!u.active ? "已停用" : u.review === "pending" ? "教師待審" : u.review === "rejected" ? "申請退回" : "已啟用"}</em></td><td>${actions.map((a) => button("op:" + a + ":" + u.id, { approve: "核准", reject: "退回", student: "改為學生", teacher: "授予教師資格", disable: "停用", enable: "啟用" }[a], "minor")).join("") || "受保護"}</td></tr>`;
            })
            .join("")}</tbody></table>`
        : '<div class="vacant"><img src="/atlas.svg" alt="">沒有符合條件的帳號</div>';
    };
    $(".tools").oninput = filter;
    filter();
  }
  function hideSide() {
    $("#side").classList.remove("open");
    $("#shade").hidden = true;
    $("main").inert = false;
    $("#side").inert = matchMedia("(max-width:1050px)").matches;
  }
  matchMedia("(max-width:1050px)").addEventListener("change", hideSide);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("#shade").hidden) {
        hideSide();
        $(".mobile").focus();
      }
      document
        .querySelectorAll("header details[open]")
        .forEach((el) => (el.open = false));
    }
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!e.target.closest("header details"))
      document
        .querySelectorAll("header details[open]")
        .forEach((el) => (el.open = false));
    if (e.target.id === "shade") hideSide();
    if (!b) return;
    if (b.matches("[data-theme-toggle]")) {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      preference("theme", next);
      b.innerHTML = icon(next === "dark" ? "sun" : "moon");
      b.setAttribute("aria-pressed", next === "dark");
    }
    if (b.matches("[data-collapse]")) {
      const compact = root.classList.toggle("compact");
      preference("nav", compact ? "compact" : "wide");
      b.setAttribute("aria-expanded", !compact);
    }
    if (b.matches("[data-reveal]")) {
      const input = b.previousElementSibling,
        show = input.type === "password";
      input.type = show ? "text" : "password";
      b.innerHTML = icon(show ? "eye-off" : "eye");
      b.setAttribute("aria-label", show ? "隱藏密碼" : "顯示密碼");
    }
  });
  document.addEventListener("input", (e) => {
    const el = e.target;
    if (
      el.closest("#app") ||
      !el.matches("input,textarea") ||
      !el.closest("form") ||
      el.type === "file"
    )
      return;
    const message = el.validity.valid
      ? ""
      : el.type === "email"
        ? "請輸入有效的電子郵件"
        : el.name === "code"
          ? "請檢查編號格式"
          : el.minLength === 12
            ? "密碼至少需要 12 個字元"
            : "請確認必填欄位";
    el.setAttribute("aria-invalid", !!message);
    const parent = el.closest("label");
    if (!parent) return;
    const tip =
      parent.querySelector(".hint") || document.createElement("small");
    tip.className = "hint";
    tip.setAttribute("aria-live", "polite");
    tip.textContent = message;
    parent.append(tip);
  });
  return {
    theme,
    landing,
    confirmChange,
    adminView,
    skeleton,
    fault,
    hideSide,
  };
})();
