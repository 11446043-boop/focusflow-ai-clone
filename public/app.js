const $ = (s) => document.querySelector(s);
let token = localStorage.ff_token,
  user = JSON.parse(localStorage.ff_user || "null"),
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
  const r = await fetch("/api" + p, {
    ...o,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && token) {
    logout();
  }
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
}
function logout() {
  localStorage.removeItem("ff_token");
  localStorage.removeItem("ff_user");
  token = null;
  user = null;
  location.reload();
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
          `<div class="hit" data-time="${r.start}"><span class="t">▶ ${fmt(r.start)}–${fmt(r.end)}</span> <span class="sm">相關度 ${r.score}</span><div>${esc(r.text)}</div></div>`,
      )
      .join("") || '<div class="sm">沒有結果</div>'
  );
}
async function showApp() {
  $("#login").classList.add("hide");
  $("#app").classList.remove("hide");
  $("#who").innerHTML =
    `${esc(user.name)}（${esc(user.role)}） <a href="#" id="logout" style="color:#38bdf8">登出</a>`;
  $("#logout").onclick = logout;
  if (user.role === "student") $("#adminBox").classList.add("hide");
  await loadList();
}
async function loadList(sel) {
  const list = await api("/videos");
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
}
$("#vsel").onchange = pick;
$("#addBtn").onclick = async () => {
  $("#addMsg").textContent = "處理中，請稍候…";
  try {
    const d = await api("/videos", {
      method: "POST",
      body: JSON.stringify({
        url: $("#ytUrl").value,
        transcript: $("#manual").value,
      }),
    });
    $("#addMsg").textContent =
      `完成：${d.segments} 段，${d.semantic ? "已建立語意索引" : "僅關鍵字搜尋（語意索引未啟用）"}`;
    await loadList(d.id);
  } catch (e) {
    $("#addMsg").textContent = e.message;
  }
};
$("#sBtn").onclick = async () => {
  const id = curId;
  if (!id) return;
  try {
    const d = await api(
      `/videos/${id}/search?q=` + encodeURIComponent($("#q").value),
    );
    if (curId === id) $("#sres").innerHTML = hits(d.results);
  } catch (e) {
    if (curId === id) $("#sres").textContent = e.message;
  }
};
$("#aBtn").onclick = async () => {
  const id = curId;
  if (!id) return;
  $("#answer").textContent = "思考中…";
  $("#ares").innerHTML = "";
  try {
    const d = await api(`/videos/${curId}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: $("#ask").value }),
    });
    if (curId !== id) return;
    $("#answer").textContent = d.answer;
    $("#ares").innerHTML =
      "<div class='sm' style='margin-top:8px'>引用片段（點擊回放）</div>" +
      hits(d.sources);
  } catch (e) {
    if (curId === id) $("#answer").textContent = e.message;
  }
};
(async () => {
  if (token && user) return showApp();
  const d = await fetch("/api/demo-users").then((r) => r.json());
  if (!d.enabled) {
    $("#loginMsg").textContent = "Demo 登入未開啟";
    return;
  }
  $("#cards").innerHTML = Object.entries(d.users)
    .map(
      ([k, u]) =>
        `<div class="card" data-r="${k}"><div style="font-size:40px">${k === "admin" ? "🛡️" : k === "teacher" ? "👩‍🏫" : "🎓"}</div><b>${esc(u.name)}</b><span class="sm">${u.role}</span></div>`,
    )
    .join("");
  document.querySelectorAll(".card").forEach(
    (c) =>
      (c.onclick = async () => {
        try {
          const r = await api("/demo-login", {
            method: "POST",
            body: JSON.stringify({ role: c.dataset.r }),
          });
          token = r.token;
          user = r.user;
          localStorage.ff_token = token;
          localStorage.ff_user = JSON.stringify(user);
          await showApp();
        } catch (e) {
          $("#loginMsg").textContent = e.message;
        }
      }),
  );
})().catch(() => {
  $("#loginMsg").textContent = "無法載入登入資訊";
});

document.addEventListener("click", (event) => {
  const hit = event.target.closest(".hit");
  if (hit) seek(Number(hit.dataset.time));
});
