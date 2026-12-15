function shortPanel(panel, id, can, videos) {
  const url = "/shorts/" + id;
  const box = tool(
    panel,
    "直式短影音｜製作與觀看",
    `<button class="solid">查看短影音</button><div></div>
 <hr><h3>製作與送審</h3>
 <label>標題<input maxlength="60"></label>
 <label>封面<select><option value="orbit">星軌</option><option value="wave">波形</option><option value="summit">山嵐</option></select></label>
 <label>影片（送審限 9:16、16 MB 以內）<input type="file" accept="video/mp4,video/webm"></label>
 <label>起始秒數<input value="0" type="number" min="0"></label><label>剪輯長度（最多 90 秒）<input value="30" type="number" min="1" max="90"></label>
 <label>全片字幕（選填）<input maxlength="20"></label><label>配音音檔（選填，取代原音）<input type="file" accept="audio/*"></label>
 <button class="soft">置中裁切並即時錄製</button><video controls playsinline hidden></video><button class="solid">送審目前預覽</button><p role="status"></p>`,
  );
  const [title, file, start, len, subtitle, audio] =
    box.querySelectorAll("input");
  const preview = box.querySelector("video"),
    status = box.lastChild;
  let movie;
  function load(blob) {
    if (preview.src) URL.revokeObjectURL(preview.src);
    movie = blob;
    preview.src = URL.createObjectURL(blob);
    preview.hidden = false;
  }
  if (can)
    movieBuilder(panel, id, videos, (clip, name) => {
      title.value = name;
      load(clip);
    });
  file.onchange = () => {
    if (file.files.length) load(file.files[0]);
  };
  const states = {
    pending: "待審",
    approved: "核准",
    live: "發布",
    offline: "下架",
    returned: "退回",
  };
  async function list() {
    const rows = await api(url);
    box.children[1].innerHTML =
      rows
        .map(
          (v) =>
            `<article><div class="cover ${v.theme}"><span>${esc(v.title)}</span></div><b>${states[v.status]} ${esc(v.reason)}</b><video controls playsinline preload="none" src="/api${url}/${v.id}"></video>${can ? { pending: ["approved", "returned"], approved: ["live"], live: ["offline"], offline: ["live"], returned: [] }[v.status].map((k) => `<button class="soft" data-id="${v.id}" data-state="${k}">${states[k]}</button>`).join("") : ""}</article>`,
        )
        .join("") || "目前沒有可觀看的短片";
  }
  bind(box, async (b) => {
    if (b === box.firstChild) return list();
    if (b.dataset.state) {
      const reason =
        b.dataset.state === "returned"
          ? prompt("請輸入退回原因，請作者修改後重新送審")
          : "";
      if (
        reason === null ||
        !(await ux.confirmChange("確認" + b.textContent + "這部短片？"))
      )
        return;
      await post(url + "/" + b.dataset.id, { status: b.dataset.state, reason });
      return list();
    }
    if (b === preview.nextElementSibling) {
      if (!title.value.trim()) throw Error("請填寫標題");
      await post("/publish/" + id, {
        file: await encodeFile(movie),
        title: title.value,
        theme: box.querySelector("select").value,
      });
      status.textContent = "已送審";
      return list();
    }
    if (
      !file.files.length ||
      +len.value < 1 ||
      +len.value > 90 ||
      +start.value < 0
    )
      throw Error("請選影片並檢查秒數");
    status.textContent = "錄製中，請保持此頁在前景…";
    preview.nextElementSibling.disabled = true;
    try {
      load(
        await cropMovie(
          file.files[0],
          +start.value,
          +len.value,
          subtitle.value,
          audio.files[0],
        ),
      );
      status.textContent = "錄製完成，請先預覽";
    } finally {
      preview.nextElementSibling.disabled = false;
      if (status.textContent.startsWith("錄製中"))
        status.textContent = "錄製失敗，請改用桌面 Chrome";
    }
  });
}
async function cropMovie(file, start, length, caption, voice) {
  if (
    !window.MediaRecorder ||
    !MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
  )
    throw Error("此瀏覽器不支援錄製");
  const video = document.createElement("video"),
    audio = new Audio(),
    canvas = document.createElement("canvas");
  canvas.width = 540;
  canvas.height = 960;
  video.playsInline = true;
  const ctx = canvas.getContext("2d"),
    ac = new AudioContext(),
    output = ac.createMediaStreamDestination();
  video.src = URL.createObjectURL(file);
  if (voice) audio.src = URL.createObjectURL(voice);
  ac.createMediaElementSource(voice ? audio : video).connect(output);
  video.muted = !!voice;
  const stream = canvas.captureStream(24);
  stream.addTrack(output.stream.getAudioTracks()[0]);
  try {
    await ac.resume();
    video.currentTime = start;
    await video.play();
    if (start >= video.duration) throw Error("超過影片長度");
    if (voice) await audio.play();
    const recorder = new MediaRecorder(stream, {
      mimeType: "video/webm;codecs=vp8,opus",
      videoBitsPerSecond: 950000,
    });
    const chunks = [];
    recorder.ondataavailable = (e) => chunks.push(e.data);
    return await new Promise((resolve, reject) => {
      recorder.onerror = () => reject(Error("錄製失敗"));
      recorder.onstop = () => resolve(new Blob(chunks, { type: "video/webm" }));
      recorder.start();
      const finish = () => {
        if (recorder.state === "recording") recorder.stop();
      };
      const timeout = setTimeout(finish, length * 1000);
      video.onended = finish;
      function frame() {
        if (recorder.state !== "recording") {
          clearTimeout(timeout);
          return;
        }
        const w = video.videoWidth,
          h = video.videoHeight,
          k = Math.max(540 / w, 960 / h);
        ctx.drawImage(
          video,
          (540 - k * w) / 2,
          (960 - k * h) / 2,
          k * w,
          k * h,
        );
        if (caption) {
          ctx.font = "bold 34px sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#101632cd";
          ctx.fillRect(0, 745, 540, 78);
          ctx.fillStyle = "white";
          ctx.fillText(caption, 270, 796, 510);
        }
        requestAnimationFrame(frame);
      }
      frame();
    });
  } finally {
    for (const item of [video, audio]) {
      item.pause();
      URL.revokeObjectURL(item.src);
    }
    stream.getTracks().forEach((t) => t.stop());
    await ac.close();
  }
}
