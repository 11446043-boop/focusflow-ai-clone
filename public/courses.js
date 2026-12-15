const campus = (() => {
  const state = { id: null, epoch: 0, start };
  let list = [],
    teachers = [],
    detail,
    tab,
    mode,
    legacy = [];
  const role = () => user.role;
  const admin = () => role() === "admin";
  const staff = () => role() !== "student";
  const root = () => "/courses/" + state.id;
  const title = () =>
    staff() ? (admin() ? "全站課程" : "課程管理") : "我的課程";
  const target = () => $("#page");
  const dialog = () => $("#editor");
  const action = (cmd, label, cls = "soft") =>
    `<button type="button" class="${cls}" data-course="${esc(cmd)}">${label}</button>`;
  const opt = (v, label, selected) =>
    `<option value="${esc(v)}" ${v === selected ? "selected" : ""}>${esc(label)}</option>`;
  const covers = { orbit: "星軌", wave: "波形", summit: "山嵐", dusk: "暮光" };
  const status = (c) =>
    c.archived ? "已封存" : c.published ? "已發布" : "草稿";
  const empty = (msg) =>
    `<div class="vacant"><img src="/horizon.svg" alt=""><p>${msg}</p></div>`;
  const input = (key, label, v = "", type = "text", max = 100) =>
    `<label>${label}<input name="${key}" type="${type}" value="${esc(v)}" maxlength="${max}" required></label>`;
  const select = (key, label, body) =>
    `<label>${label}<select name="${key}" required>${body}</select></label>`;
  const textarea = (key, label, v = "") =>
    `<label class="wide">${label}<textarea name="${key}" rows="3" maxlength="3000" required>${esc(v)}</textarea></label>`;
  const badge = (c) =>
    `<em class="flag ${c.published && !c.archived ? "live" : ""}">${status(c)}</em>`;
  const total = (key) => list.reduce((s, c) => s + c[key], 0);
  function reset() {
    state.epoch++;
    $("#app").classList.add("hide");
    studio.close();
    target().innerHTML = ux.skeleton;
  }
  async function start(k) {
    mode = k;
    state.id = null;
    reset();
    const current = state.epoch;
    const data = await api("/courses");
    if (current !== state.epoch) return;
    list = data.list;
    teachers = data.teachers;
    legacy = admin() ? await api("/courses/legacy") : [];
    if (current !== state.epoch) return;
    const heading =
      { ai: "AI 智慧助教", roster: "修課學生", video: "教材與影片" }[k] ||
      title();
    const note =
      {
        ai: "選擇課程，搜尋逐字稿或針對教材提問。",
        roster: "選擇課程，檢視名單及加入申請。",
        video: "選擇課程，開啟教學影片與逐字稿。",
      }[k] ||
      (staff()
        ? "管理課程內容、公告與修課名單。"
        : user.review === "pending"
          ? "教師資格審核中，目前使用學生權限。"
          : user.review === "rejected"
            ? "教師申請已退回，請聯絡管理員。"
            : "選擇課程，查看公告、教材與 AI 助教。");
    const stats = staff()
      ? [
          ["book-open", "課程總數", list.length],
          [
            "layers",
            "已發布",
            list.filter((c) => c.published && !c.archived).length,
          ],
          ["users", "修課人次", total("students")],
          ["video", "教材影片", total("videos")],
        ]
      : [];
    const facet = (key) =>
      [...new Set(list.map((c) => c[key]))].map((s) => opt(s, s)).join("");
    target().innerHTML = `<div class="camp">
${k === "home" ? `<section class="welcome"><small>${homes[user.role]}</small><h1>你好，${esc(user.name)}</h1><p>${staff() ? "從課程概覽發布公告，或直接管理教材與學生。" : "到進度與紀錄，接著上次的片段繼續學習。"}</p><div class="actions">${(staff() ? ["roster", "video", "ai"] : ["ai", "video", "learn"]).map((x) => button(x, icon(items[x][0]) + items[x][1])).join("")}</div></section>` : ""}
 <div class="spread"><div><h1>${heading}</h1><p>${note}</p></div>${staff() ? action("new", icon("plus") + "新增課程", "solid") : action("join", icon("plus") + "加入課程", "solid")}</div>
 ${stats.length ? '<div class="metrics">' + stats.map(([ic, l, v]) => `<div><i>${icon(ic)}</i><div><small>${l}</small><b>${v}</b></div></div>`).join("") + "</div>" : ""}
 ${admin() && legacy.length ? action("legacy", "未分配教材 · " + legacy.length + " 部　管理指派") : ""}
 <div class="tools"><input id="filter" aria-label="搜尋課程" placeholder="搜尋課程名稱、代碼或教師"><select id="category" aria-label="分類"><option value="">所有分類</option>${facet("category")}</select>
 <select id="term" aria-label="學期"><option value="">所有學期</option>${[...new Set(list.map((c) => c.year + " · " + c.term))].map((s) => opt(s, s)).join("")}</select>
 ${staff() ? '<select id="status" aria-label="狀態"><option value="">全部狀態</option><option>已發布</option><option>草稿</option><option>已封存</option></select>' : ""}</div>
 <div id="catalog"></div>${k === "home" && !staff() ? `<h2>最新課程公告</h2><div class="box">${data.announcements.map((a) => action("open:" + a.course, `<b>${esc(list.find((c) => c.id === a.course)?.name || "")}</b> ${esc(a.title)} <small>${when(a.posted)}</small>`, "entry")).join("") || "尚無公告"}</div>` : ""}</div>`;
    $(".tools").oninput = filter;
    filter();
  }
  function filter() {
    const q = $("#filter").value.toLowerCase().trim(),
      cat = $("#category").value,
      term = $("#term").value,
      flag = $("#status")?.value;
    const selected = list.filter(
      (c) =>
        [c.name, c.code, c.instructor].join(" ").toLowerCase().includes(q) &&
        (!cat || cat === c.category) &&
        (!term || term === c.year + " · " + c.term) &&
        (!flag || flag === status(c)),
    );
    $("#catalog").innerHTML = selected.length
      ? `<div class="catalog">${selected
          .map(
            (c) => `<article>
 <div class="cover ${c.cover}">${photo(c)}<span>${esc(c.code)}</span>${badge(c)}</div>
 <div class="info"><small>${esc(c.category)}　·　${c.year} 學年度 ${esc(c.term)}</small>
 <h2>${esc(c.name)}</h2><p>${icon("user-round")}${esc(c.instructor)}</p><p>${icon("clock")}${esc(c.schedule)} · ${esc(c.location)}</p>
 <footer><small>${staff() ? c.students + " 位學生" : c.videos + " 部影片"}</small>${action("open:" + c.id, (mode === "roster" ? "管理名單" : mode === "ai" ? "開始提問" : "進入課程") + icon("arrow-right"), "plain")}</footer></div></article>`,
          )
          .join("")}</div>`
      : empty(
          list.length
            ? "沒有符合條件的課程。"
            : staff()
              ? "尚無課程，請先新增課程。"
              : "尚無課程，請向教師索取邀請碼。",
        );
  }
  const names = {
    overview: "課程概覽",
    media: "教材與 AI 助教",
    roster: "修課學生",
    logs: "操作紀錄",
  };
  async function open(id, section = "overview") {
    reset();
    state.id = id;
    tab = section;
    const current = state.epoch;
    const data = await api(root());
    if (current !== state.epoch) return;
    detail = data;
    const c = data.course,
      can = staff() && !c.archived;
    target().innerHTML = `<div class="camp">
 ${action("back", "← " + title(), "plain")}
 <div class="spread"><div><h1>${esc(c.name)} ${staff() ? badge(c) : ""}</h1><p>${esc(c.code)}　·　${esc(c.instructor)}　·　${c.year} 學年度 ${esc(c.term)}</p></div>
 <div>${can ? action("edit", "編輯課程") : ""} ${staff() ? action(c.archived ? "restore" : "archive", c.archived ? "恢復課程" : "封存課程") : ""}</div></div>
 <nav class="ctabs">${Object.entries(names)
   .slice(0, staff() ? 4 : 2)
   .map(([v, l]) => action("tab:" + v, l, section === v ? "on" : ""))
   .join("")}</nav>
 <div id="panel"></div></div>`;
    const panel = $("#panel");
    if (tab === "logs") {
      panel.innerHTML =
        '<div class="box">' +
        data.logs
          .map(
            (l) =>
              `<div class="entry"><small>${when(l.happened)}</small><b>${esc(l.name)}</b>${esc(l.action)}</div>`,
          )
          .join("") +
        "</div>";
      return;
    }
    if (tab === "roster") return members(can);
    if (tab === "media") {
      panel.innerHTML = `<div class="spread"><p>僅搜尋本課程已授權的影片與逐字稿。</p>${can && data.videos.length ? action("assign", "設定影片章節") : ""}</div>`;
      $("#app").classList.remove("hide");
      $("#adminBox").classList.toggle("hide", !can);

      $("#chapterPick").innerHTML = chapterOptions();
      $("#manual").value = $("#ytUrl").value = $("#addMsg").textContent = "";

      $("#scope").value = "course";
      studio.init(data);
      return loadList();
    }
    const clip = (v) =>
      action("watchclip:" + v.id, icon("play") + esc(v.title), "clip");
    panel.innerHTML = `<div class="overview"><div class="box chapters"><div class="spread"><h3>課程章節</h3>${can ? action("chapter", "新增章節") : ""}</div>
 ${data.chapters
   .map(
     (h) =>
       `<div class="chapter"><b>${h.position}. ${esc(h.title)}</b> ${can ? action("chapter:" + h.id, "編輯", "plain") : ""}${data.videos
         .filter((v) => v.chapter === h.id)
         .map(clip)
         .join("")}</div>`,
   )
   .join("")}
 ${data.videos
   .filter((v) => !v.chapter)
   .map(clip)
   .join("")}
 ${!data.chapters.length && !data.videos.length ? "<p>尚無章節或影片</p>" : ""}</div>
 <div><div class="box"><div class="cover ${c.cover}">${photo(c)}<span>${esc(c.category)}</span></div><h3>課程介紹</h3><p class="prose">${esc(c.description)}</p><p>${icon("clock")} ${esc(c.schedule)}　·　${esc(c.location)}</p></div>
 <div class="box"><div class="spread"><h3>課程公告</h3>${can ? action("announce", "新增公告") : ""}</div>${data.announcements.map((a) => `<div class="chapter"><b>${esc(a.title)}</b> ${can ? action("announce:" + a.id, "編輯", "plain") : ""}<small>${when(a.posted)}</small><p class="prose">${esc(a.body)}</p></div>`).join("") || "<p>目前沒有公告。</p>"}</div></div></div>`;
    extensions(panel, data, can);
  }

  function members(can) {
    const { roster, invite } = detail;
    $("#panel").innerHTML =
      `<div class="box"><div class="spread"><div><h3>課程邀請碼</h3>
 <small>${invite ? `${invite.enabled ? "使用 " + invite.uses + " / " + invite.quota + " 次" : "已停用"} · ${invite.approval ? "需審核" : "直接加入"} · ${when(invite.expires)} 到期` : "尚未產生邀請碼"}</small></div>
 <div>${can ? action("invite", invite ? "重新產生" : "產生邀請碼") + (invite?.enabled ? action("disable", "停用") : "") : ""}</div></div></div>
 <div class="box"><div class="spread"><h3>修課名單 · ${detail.course.students} 人</h3><div>
 ${action("export", "匯出 CSV")}${can ? action("csv", "批次匯入") + action("add", "新增學生", "solid") : ""}</div></div>
 <input id="studentFilter" placeholder="搜尋姓名或學號" aria-label="搜尋學生"><div id="people"></div></div>`;
    const filter = () => {
      const q = $("#studentFilter").value.trim().toLowerCase();
      const found = roster.filter((r) =>
        (r.code + " " + r.name).toLowerCase().includes(q),
      );
      $("#people").innerHTML = found.length
        ? `<div class="scroll"><table><thead><tr><th>姓名</th><th>學號</th><th>狀態</th><th>管理</th></tr></thead><tbody>${found.map((r) => `<tr><td>${esc(r.name)}</td><td>${esc(r.code)}</td><td><em class="flag ${r.status === "active" ? "live" : ""}">${r.status === "active" ? "修課中" : "待審核"}</em></td><td>${!can ? "—" : r.status === "active" ? action("remove:" + r.id, "移除", "plain") : action("approve:" + r.id, "核准") + action("reject:" + r.id, "退回", "plain")}</td></tr>`).join("")}</tbody></table></div>`
        : empty("目前沒有符合條件的學生。");
    };
    $("#studentFilter").oninput = filter;
    filter();
  }
  function modal(title, fields, save, label = "儲存") {
    const d = dialog();
    d.innerHTML = `<div class="spread"><h2>${title}</h2>${action("close", "關閉", "plain")}</div><form>${fields}<p class="warning" role="alert"></p>${save ? `<button class="primary">${label}</button>` : ""}</form>`;
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    const form = d.querySelector("form");
    form.onsubmit = async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!save) return;
      const submit = form.querySelector(".primary");
      if (submit.disabled) return;
      submit.disabled = true;
      submit.classList.add("busy");
      try {
        await save(Object.fromEntries(new FormData(form)), form);
      } catch (err) {
        if (d.open) form.querySelector(".warning").textContent = err.message;
        else toast(err.message);
      } finally {
        submit.disabled = false;
        submit.classList.remove("busy");
      }
    };
  }
  const photo = (c) =>
    c.cover === "custom"
      ? `<img loading="lazy" class="usercover" alt="" src="/api/courses/${c.id}/cover">`
      : "";
  async function readPhoto(file) {
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size > 1048576
    )
      throw Error("請選擇 1 MB 以內的 JPEG、PNG 或 WebP");
    const reader = new FileReader();
    const src = await new Promise((resolve, reject) => {
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(Error("讀取失敗"));
      reader.readAsDataURL(file);
    });
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch {
      throw Error("圖片無法解碼");
    }
    if (img.naturalWidth * img.naturalHeight > 16000000)
      throw Error("請選擇 1600 萬畫素以內的圖片");
    return src;
  }
  function edit(c = {}) {
    modal(
      c.id ? "編輯課程" : "新增課程",
      `<div class="editgrid">
 ${input("name", "課程名稱", c.name)}${input("code", "課程代碼", c.code, "text", 32)}
 ${input("year", "學年度", c.year || new Date().getFullYear() - 1911, "number")}
 ${select("term", "學期", ["上學期", "下學期", "暑期"].map((t) => opt(t, t, c.term)).join(""))}
 ${input("category", "課程分類", c.category)}${input("schedule", "上課時間", c.schedule)}${input("location", "上課地點", c.location)}
 ${admin() ? select("teacher", "授課教師", teachers.map((t) => opt(t.id, t.name + " · " + t.code, c.teacher)).join("")) : `<label>授課教師<input disabled value="${esc(user.name)}"></label>`}
 ${textarea("description", "課程介紹", c.description)}
 <div class="wide">課程封面<div class="covers">${Object.entries(covers)
   .map(
     ([key, label]) =>
       `<label><div class="cover ${key}"></div><input type="radio" name="cover" value="${key}" ${key === (c.cover || "orbit") ? "checked" : ""}>${label}</label>`,
   )
   .join(
     "",
   )}</div><label><input id="custom" type="radio" name="cover" value="custom" ${c.cover === "custom" ? "checked" : ""}> 自訂圖片</label><input id="upload" aria-label="自訂封面" type="file" accept="image/jpeg,image/png,image/webp"><small>JPEG、PNG 或 WebP，最大 1 MB、1600 萬畫素。置中裁切至 960 × 420。</small><div id="preview">${photo(c)}</div></div>
 ${select("published", "發布狀態", opt("draft", "草稿") + opt("published", "已發布", c.published ? "published" : ""))}</div>`,
      async (data) => {
        if (data.cover === "custom" && $("#upload").files.length)
          data.image = await readPhoto($("#upload").files[0]);
        const result = await post(c.id ? root() + "/edit" : "/courses", {
          ...data,
          published: data.published === "published",
        });
        dialog().close();
        toast("課程已儲存");
        await open(result.id);
      },
    );
    const picker = $("#upload"),
      preview = $("#preview"),
      warning = dialog().querySelector(".warning");
    picker.onchange = async () => {
      const file = picker.files[0];
      if (!file) return;
      $("#custom").checked = true;
      preview.replaceChildren();
      warning.textContent = "";
      try {
        const image = new Image();
        image.src = await readPhoto(file);
        image.alt = "封面預覽";
        if (file === picker.files[0]) preview.replaceChildren(image);
      } catch (err) {
        warning.textContent = err.message;
      }
    };
  }
  async function apply(op, data) {
    const currentId = state.id;
    const result = await post(root() + "/" + op, data);
    dialog().close();
    toast("已更新課程");
    await open(currentId, tab);
    if (result.code)
      modal(
        "邀請碼僅顯示一次",
        `<input readonly value="${esc(result.code)}"><small>請保存在安全位置。重新產生後，舊碼立即失效。</small>`,
      );
  }
  function chapterOptions() {
    return (
      opt("", "未分類") +
      detail.chapters.map((c) => opt(c.id, c.title)).join("")
    );
  }
  function csv() {
    modal(
      "批次匯入學生",
      `<p>請使用單欄「學號」UTF-8 CSV，最多 200 筆、64 KB。</p><a href="/students.csv" download>下載 CSV 範本</a><input name="file" type="file" accept=".csv,text/csv" required>`,
      async ({ file }) => {
        if (file.size > 65536 || !file.name.toLowerCase().endsWith(".csv"))
          throw Error("僅支援 64 KB 以內的 CSV");
        let csv;
        try {
          csv = new TextDecoder("utf-8", { fatal: true }).decode(
            await file.arrayBuffer(),
          );
        } catch {
          throw Error("請以 UTF-8 編碼儲存 CSV");
        }
        const payload = { filename: file.name, mime: file.type, csv };
        const result = await post(root() + "/preview", payload);
        const valid = result.rows.every((r) => !r.error);
        modal(
          "匯入預覽",
          `<p>${valid ? "請核對下列學生。" : "請修正錯誤後重新選檔。"}</p>${result.rows.map((r) => `<div class="entry">第 ${r.line} 列 · ${esc(r.code)} · ${esc(r.error || r.name)}</div>`).join("")}`,
          valid ? () => apply("import", payload) : null,
          "確認匯入",
        );
      },
      "預覽名單",
    );
  }
  async function run(cmd, id) {
    switch (cmd) {
      case "close":
        return dialog().close();
      case "back":
        return start(mode);
      case "new":
        if (admin() && !teachers.length) return toast("請先核准至少一位教師");
        return edit();
      case "edit":
        return edit(detail.course);
      case "open":
        return open(
          id,
          mode === "roster"
            ? "roster"
            : ["ai", "video"].includes(mode)
              ? "media"
              : "overview",
        );
      case "tab":
        return open(state.id, id);
      case "watchclip":
        await open(state.id, "media");
        $("#vsel").value = id;
        return pick();
      case "join":
        return modal(
          "加入課程",
          input("code", "課程邀請碼"),
          async (d) => {
            const result = await post("/courses/join", d);
            dialog().close();
            toast(
              result.status === "pending"
                ? "已送出，等待教師審核"
                : "已加入課程",
            );
            await start(mode);
          },
          "送出",
        );
      case "legacy":
        if (!list.some((c) => !c.archived))
          return toast("請先建立或恢復一門課程");
        return modal(
          "指派舊教材",
          select(
            "video",
            "未分配影片",
            legacy.map((v) => opt(v.id, v.title)).join(""),
          ) +
            select(
              "course",
              "目標課程",
              list
                .filter((c) => !c.archived)
                .map((c) => opt(c.id, c.name))
                .join(""),
            ),
          async (d) => {
            await post("/courses/" + d.course + "/assign", d);
            dialog().close();
            toast("已指派教材");
            await start(mode);
          },
        );
      case "assign":
        return modal(
          "設定影片章節",
          select(
            "video",
            "影片",
            detail.videos.map((v) => opt(v.id, v.title)).join(""),
          ) +
            `<label>章節<select name="chapter">${chapterOptions()}</select></label>`,
          (d) => apply(cmd, d),
        );
      case "invite":
        return modal(
          "產生邀請碼",
          input("hours", "有效時間（小時）", 24, "number") +
            input("quota", "使用次數上限", 30, "number") +
            select(
              "approval",
              "加入方式",
              opt("direct", "直接加入") + opt("approval", "送交教師審核"),
            ),
          (d) => apply(cmd, { ...d, approval: d.approval === "approval" }),
          "產生並停用舊碼",
        );
      case "add":
        return modal("新增既有學生", input("code", "學號"), (d) =>
          apply(cmd, d),
        );
      case "csv":
        return csv();
      case "export":
        location.assign("/api" + root() + "/export");
        return;
      case "announce":
      case "chapter": {
        const ch = cmd === "chapter";
        const x =
          (ch ? detail.chapters : detail.announcements).find(
            (a) => a.id === id,
          ) || {};
        return modal(
          (id ? "編輯" : "新增") + (ch ? "章節" : "公告"),
          input("title", "標題", x.title) +
            (ch
              ? input(
                  "position",
                  "排列順序",
                  x.position || detail.chapters.length + 1,
                  "number",
                )
              : textarea("body", "公告內容", x.body)) +
            (id
              ? '<label><input type="checkbox" name="hide">隱藏此項目（保留教材）</label>'
              : ""),
          (d) => apply(cmd, { ...d, id, hidden: d.hide === "on" }),
        );
      }
      default:
        if (
          ![
            "archive",
            "restore",
            "remove",
            "approve",
            "reject",
            "disable",
          ].includes(cmd)
        )
          return;
        if (
          await ux.confirmChange(
            "確認變更課程狀態或修課資格？變更後會立即更新存取權限。",
          )
        )
          await apply(cmd, { student: id });
    }
  }
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-course]");
    if (!btn) return;
    btn.disabled = true;
    try {
      await run(...btn.dataset.course.split(":"));
    } catch (err) {
      toast(err.message);
    } finally {
      btn.disabled = false;
    }
  });
  state.open = open;
  return state;
})();
