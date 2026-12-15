const studio = (() => {
  let generation = 0,
    choice = 0,
    detail,
    local,
    requested,
    provider,
    results = [],
    videoMap = [];
  const el = (id) => document.getElementById(id);
  function pane(key) {
    el("app").dataset.pane = key;
    document
      .querySelectorAll(".paneTabs button")
      .forEach((b) => b.setAttribute("aria-pressed", b.dataset.pane === key));
  }
  let stopTracking = () => {};
  function release() {
    stopTracking();
    stopTracking = () => {};
    if (local) {
      local.pause();
      local.removeAttribute("src");
      local.load();
      local.remove();
      local = null;
    }
    player?.destroy?.();
    player = null;
    el("player")?.remove();
    const slot = document.createElement("div");
    slot.id = "player";
    el("emptyPlayer").before(slot);
  }
  function close() {
    el("range").hidden = true;
    el("chapterPick").hidden = true;
    generation++;
    choice++;
    curId = null;
    requested = null;
    detail = null;
    release();
    document.body.classList.remove("learning");
  }
  function init(data) {
    el("shareQuestion").checked = false;
    el("subtitle").value = "";
    close();
    detail = data;
    el("range").hidden = !data;
    el("chapterPick").hidden = !data;
    document.body.classList.add("learning");
    el("chat").innerHTML =
      `<div class="reply introChat"><strong>想先釐清哪個觀念？</strong><p>輸入問題，從課程教材中找出相關段落。點選引用即可回到影片。</p></div>`;
    el("model").textContent = data?.ai
      ? "已設定 Gemini · 回答請核對原文"
      : "教材檢索模式 · 未啟用生成式 AI";
    el("sres").replaceChildren();
    el("transcript").replaceChildren();
    for (const name of ["ask", "q"]) el(name).value = "";
    for (const id of ["aBtn", "sBtn", "addBtn"]) el(id).disabled = false;
    el("adminBox").open = false;
    pane("watch");
  }
  function markText(text, term) {
    if (!term) return esc(text);
    const clean = term.replace(/[.*+?^`{}()|[\]\\$]/g, "\\$&");
    return text
      .split(new RegExp("(" + clean + ")", "ig"))
      .map((s, i) => (i % 2 ? "<mark>" + esc(s) + "</mark>" : esc(s)))
      .join("");
  }
  function hits(list, term = "") {
    return (
      list
        .map(
          (r) =>
            `<button type="button" class="cite" data-start="${r.start}" data-source="${esc(r.video || curId)}"><strong>${icon("play")} ${fmt(r.start)} · ${esc(r.title || "目前影片")}</strong><span>${markText(r.text, term)}</span></button>`,
        )
        .join("") || "<small>找不到相關片段，請換個關鍵字。</small>"
    );
  }
  function transcript() {
    const term = el("q").value.trim();
    el("transcript").innerHTML = results
      .map(
        (s) =>
          `<button type="button" class="line" data-start="${s.start}" data-source="${esc(curId)}"><time>${fmt(s.start)}</time><span>${markText(s.text, term)}</span></button>`,
      )
      .join("");
  }
  function list() {
    let n = 0;
    function buttons(items) {
      return items
        .map(
          (v) =>
            `<button type="button" data-clip="${esc(v.id)}" aria-current="${curId === v.id}"><small>${String(++n).padStart(2, "0")}</small><span>${esc(v.title)}</span>${icon(curId === v.id ? "play" : "video")}</button>`,
        )
        .join("");
    }
    el("playlist").innerHTML =
      (detail?.chapters || [])
        .map(
          (c) =>
            `<h3>${esc(c.title)}</h3>${buttons(videoMap.filter((v) => v.chapter === c.id)) || "<small>尚無影片</small>"}`,
        )
        .join("") +
      buttons(
        videoMap.filter(
          (v) => !detail?.chapters.some((c) => c.id === v.chapter),
        ),
      );
  }
  async function reload(selected) {
    const rev = generation;
    const data = await api("/videos");
    if (rev !== generation) return;
    videoMap = data;
    el("vsel").innerHTML = data
      .map((v) => `<option value="${esc(v.id)}">${esc(v.title)}</option>`)
      .join("");
    for (const id of ["q", "ask", "sBtn", "aBtn"])
      el(id).disabled = !data.length;
    el("emptyPlayer").hidden = !!data.length;
    el("videoTitle").textContent = data.length
      ? "載入中…"
      : "尚無可以播放的教材";
    el("videoIntro").textContent = "";
    if (selected) el("vsel").value = selected;
    return pick();
  }
  function youtube() {
    if (window.YT?.Player) return Promise.resolve();
    if (!provider)
      provider = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        const fail = () => {
          clearTimeout(timer);
          provider = null;
          script.remove();
          reject(Error("播放器無法載入，仍可閱讀逐字稿。"));
        };
        const timer = setTimeout(fail, 12000);
        window.onYouTubeIframeAPIReady = () => {
          clearTimeout(timer);
          resolve();
        };
        script.onerror = fail;
        script.src = "https://www.youtube.com/iframe_api";
        document.body.append(script);
      });
    return provider;
  }
  async function pick(second = null) {
    const id = el("vsel").value || null;
    curId = id;
    list();
    release();
    requested = second;
    results = [];
    transcript();
    const rev = ++choice;
    el("suggestions").replaceChildren();
    if (!id) return;
    const v = await api("/videos/" + id);
    if (rev !== choice) return;
    results = v.segments;
    transcript();
    el("videoTitle").textContent = v.title;
    el("videoIntro").textContent =
      v.description ||
      detail?.course.description ||
      "選擇逐字稿中的時間即可回到教學片段。";
    const concept = results[0]?.text.split(/[，。？！]/)[0].slice(0, 12);
    el("suggestions").innerHTML = [
      concept ? "「" + concept + "」是什麼意思？" : "這段在講什麼？",
      "請整理「" + v.title.slice(0, 20) + "」的重點",
    ]
      .map((q) => `<button data-suggestion>${esc(q)}</button>`)
      .join("");
    if (v.sample || v.uploaded) {
      local = document.createElement("video");
      local.controls = true;
      local.playsInline = true;
      local.preload = "metadata";
      local.src = v.uploaded
        ? "/api/media/" + id + "?course=" + campus.id
        : "/api/videos/" + id + "/sample?course=" + campus.id;
      local.setAttribute("aria-label", v.title);
      el("player").replaceWith(local);
      stopTracking = watchTime(campus.id, id, () => ({
        time: local.currentTime,
        duration: local.duration,
        playing: !local.paused && !local.seeking,
      }));
      if (requested !== null) jump(requested);
    } else {
      try {
        await youtube();
        if (rev !== choice) return;
        player = new YT.Player("player", {
          videoId: id,
          width: "100%",
          height: "100%",
          events: {
            onReady: () => {
              if (rev === choice)
                stopTracking = watchTime(campus.id, id, () => ({
                  time: player.getCurrentTime?.(),
                  duration: player.getDuration?.(),
                  playing: player.getPlayerState?.() === 1,
                }));
              if (rev === choice && requested !== null) jump(requested);
            },
            onError: () => {
              if (rev === choice) toast("無法播放此影片，請檢查影片權限。");
            },
          },
        });
      } catch (e) {
        if (rev === choice) toast(e.message);
      }
    }
  }
  function jump(t) {
    requested = t;
    if (local) {
      local.currentTime = t;
      const clip = local;
      clip.play().catch((err) => {
        if (clip === local && err.name === "NotAllowedError")
          toast("請按播放鍵繼續");
      });
      return;
    }
    if (player?.seekTo) seek(t);
  }
  const route = () =>
    campus.id && el("scope").value === "course"
      ? "/courses/" + campus.id
      : "/videos/" + curId;
  async function submit(e) {
    e.preventDefault();
    const asking = e.target.id === "askForm",
      input = el(asking ? "ask" : "q"),
      btn = el(asking ? "aBtn" : "sBtn");
    const value = input.value.trim(),
      rev = generation,
      url = route();
    if (!value || !curId || btn.disabled) return;
    btn.disabled = true;
    const output = asking ? document.createElement("div") : el("sres");
    if (asking) {
      el("chat").insertAdjacentHTML(
        "beforeend",
        '<div class="question">' + esc(value) + "</div>",
      );
      input.value = "";
      output.className = "reply";
      el("chat").append(output);
    }
    output.innerHTML = '<span class="busy">正在搜尋授權教材…</span>';
    if (asking) el("chat").scrollTop = el("chat").scrollHeight;
    try {
      if (asking) {
        const r = await post(url + "/ask", {
          question: value,
          share: el("shareQuestion").checked,
        });
        el("shareQuestion").checked = false;
        if (rev !== generation) return;
        output.innerHTML = `<small>${r.generated ? "Gemini 回答 · 請核對來源" : "教材檢索 · 未產生 AI 回答"}</small><p>${esc(r.answer)}</p>${hits(r.sources, value)}`;
      } else {
        const d = await api(url + "/search?q=" + encodeURIComponent(value));
        if (rev === generation && input.value.trim() === value)
          output.innerHTML = hits(d.results, value);
      }
    } catch (err) {
      output.textContent = err.message;
    } finally {
      if (rev === generation) {
        btn.disabled = false;
        if (asking) output.scrollIntoView({ block: "nearest" });
      }
    }
  }
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("#app button");
    if (!btn) return;
    const d = btn.dataset;
    try {
      if (d.pane) pane(d.pane);
      if (d.suggestion !== undefined) {
        el("ask").value = btn.textContent;
        el("ask").focus();
      }
      if (d.clip || d.source) {
        pane("watch");
        const id = d.clip || d.source;
        if (!videoMap.some((v) => v.id === id)) return;
        if (id !== curId) {
          el("vsel").value = id;
          await pick(d.source ? Number(d.start) : null);
        } else if (d.source) jump(Number(d.start));
        if (innerWidth <= 1050) el("app").scrollIntoView({ block: "start" });
      }
    } catch (e) {
      toast(e.message);
    }
  });
  el("q").oninput = () => {
    el("sres").replaceChildren();
    transcript();
  };
  el("searchForm").onsubmit = el("askForm").onsubmit = submit;
  el("vsel").onchange = () => pick();
  el("addBtn").onclick = async () => {
    const rev = generation;
    el("addBtn").disabled = true;
    el("addMsg").textContent = "正在建立索引…";
    try {
      const r = await post("/videos", {
        url: el("ytUrl").value,
        language: el("captionLanguage").value,
        transcript: el("manual").value,
        chapter: el("chapterPick").value,
      });
      if (rev !== generation) return;
      el("addMsg").textContent =
        `完成 · ${r.segments} 段 · ${r.semantic ? "語意索引" : "關鍵字搜尋"}`;
      await reload(r.id);
    } catch (e) {
      if (rev === generation) el("addMsg").textContent = e.message;
    } finally {
      if (rev === generation) el("addBtn").disabled = false;
    }
  };
  return { init, close, pick, reload };
})();
function loadList(id) {
  return studio.reload(id);
}
function pick() {
  return studio.pick();
}
