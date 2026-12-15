function watchTime(course, id, read) {
  if (!formal || user.role !== "student" || !course) return () => {};
  let set = new Set(),
    last = null,
    since = 0,
    current = 0,
    total = 0;
  const flush = () => {
    if (!set.size) return;
    const seconds = [...set].slice(-30);
    set.clear();
    api("/learning/" + id + "?course=" + course, {
      method: "POST",
      keepalive: true,
      body: JSON.stringify({ seconds, position: current, duration: total }),
    }).catch(() => toast("未能同步觀看紀錄"));
  };
  function tick() {
    const { time, duration, playing } = read();
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration <= 0)
      return;
    const now = performance.now();
    if (
      last !== null &&
      time > last &&
      time - last <= Math.min(2, (now - since) / 400 + 0.25)
    ) {
      for (let n = Math.floor(last); n < Math.ceil(time) && n < duration; n++)
        set.add(n);
      current = Math.min(duration, time);
      total = duration;
    }
    last = playing ? time : null;
    since = now;
    if (!playing || set.size >= 10) flush();
  }
  const timer = setInterval(tick, 400);
  window.addEventListener("pagehide", flush);
  return () => {
    clearInterval(timer);
    tick();
    flush();
    window.removeEventListener("pagehide", flush);
  };
}
async function historyPage(el) {
  const rows = await api("/learning");
  if (page !== "learn") return;
  el.innerHTML = `<section class="welcome"><small>我的學習足跡</small><h1>從上次停下的地方繼續</h1><p>依播放時經過的秒數估算，跳轉不會補計中間的內容。</p></section><div class="track">${rows.map((r, i) => `<article class="box"><small>${esc(r.name)} · ${when(r.updated)}</small><h2>${esc(r.title)}</h2><progress max="${r.duration}" value="${r.seconds}"></progress><p>已觀看約 ${Math.min(100, Math.round((100 * r.seconds) / r.duration))}%　·　全長 ${fmt(r.duration)}</p><button data-resume="${i}" class="solid">${icon("play")} 從 ${fmt(r.position)} 繼續</button></article>`).join("") || '<div class="vacant"><img src="/atlas.svg" alt="">播放影片後就會顯示紀錄。</div>'}</div>`;
  bind(el.querySelector(".track"), async (b) => {
    const r = rows[b.dataset.resume];
    await campus.open(r.course, "media");
    $("#vsel").value = r.video;
    await studio.pick(r.position >= r.duration - 0.5 ? 0 : r.position);
  });
}
async function servicePage(el) {
  const r = await api("/admin/services");
  if (page !== "services") return;
  el.innerHTML = `<section class="welcome"><small>平台管理</small><h1>服務與連線</h1><p>憑證只由主機環境注入。設定齊全仍需驗證連線。</p></section><section class="track">${["ai", "line"].map((key) => `<article class="box"><i>${icon(key === "ai" ? "sparkles" : "activity")}</i><h2>${key === "ai" ? "Gemini 智慧助教" : "LINE 官方帳號"}</h2><em>${r[key] ? "已提供設定" : "設定未齊"} · ${r.preferences[key] ? "允許使用" : "已停用"}</em><p>${key === "ai" ? "生成模型 " + esc(r.model) + "<br>向量模型 " + esc(r.embed) + "<br>設定 GEMINI_API_KEY" : "設定 LINE_TOKEN、LINE_SECRET 及 APP_URL<br>" + esc(r.url)}</p><button class="solid" data-key="${key}">${r.preferences[key] ? "停用" : "啟用"}</button><button data-key="${key}" data-check ${r[key] && r.preferences[key] ? "" : "disabled"}>測試連線</button><p role="status"></p></article>`).join("")}</section>`;
  bind(el.querySelector(".track"), async (b) => {
    const key = b.dataset.key,
      check = b.hasAttribute("data-check");
    if (
      !(await ux.confirmChange(
        check
          ? "將聯絡外部服務，可能計入用量。確認測試？"
          : "將變更全站服務設定，是否繼續？",
      ))
    )
      return;
    await post("/admin/services", {
      key,
      value: check ? "check" : !r.preferences[key],
    });
    if (check)
      b.parentElement.lastChild.textContent =
        key === "ai"
          ? "生成模型回應正常，向量另需測試"
          : "機器人資訊可讀，Webhook 另需測試";
    else await servicePage(el);
  });
}
function movieBuilder(panel, id, videos, use) {
  const box = tool(
    panel,
    "AI 旁白與自動製片",
    `<p>先核對每句旁白，每句最多 32 字，較長的句子會分鏡。配音採本機合成中文語音。</p><label>標題<input maxlength="60"></label><label>授權教材<select>${videos.map((v) => `<option value="${esc(v.id)}">${esc(v.title)}</option>`).join("")}</select></label><button class="soft" ${videos.length ? "" : "disabled"}>Gemini 草擬旁白</button><label>逐句旁白與字幕<textarea rows="5" maxlength="280" placeholder="每行一句，最多 12 句"></textarea></label><button class="solid">製作配音短片</button><p role="status"></p><video controls playsinline hidden></video><a hidden download="FocusFlow.mp4">下載 MP4</a>`,
  );
  const [title, video, script] = box.querySelectorAll("input,select,textarea"),
    status = box.querySelector("[role=status]"),
    out = box.querySelector("video");
  bind(box, async (b) => {
    const body = {
      topic: title.value,
      script: script.value,
      video: video.value,
    };
    if (!body.topic.trim()) throw Error("請填寫標題");
    if (b.className === "soft") {
      script.value = (await post("/reel/" + id, { ...body, ai: true })).draft;
      return;
    }
    status.textContent = "合成語音與逐句字幕中…";
    try {
      const r = await fetch("/api/reel/" + id, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-FocusFlow": "1" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw Error((await r.json()).error);
      const clip = await r.blob();
      if (out.src) URL.revokeObjectURL(out.src);
      out.src = box.lastChild.href = URL.createObjectURL(clip);
      out.hidden = box.lastChild.hidden = false;
      use(clip, body.topic);
      status.textContent = "成片已帶入「直式短影音」待送審區，請預覽後再送審。";
    } catch (e) {
      status.textContent = e.message;
    }
  });
}
