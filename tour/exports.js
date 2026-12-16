// 以瀏覽器字型排版，讓中文在未安裝相同字型的電腦仍可閱讀。
function canvas(w, h) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  return el.getContext("2d", { alpha: false });
}
function wrap(ctx, text, width) {
  const result = [];
  for (const line of text.split("\n")) {
    let row = "",
      size = 0;
    for (const char of line) {
      const w = ctx.measureText(char).width;
      if (size + w > width) {
        result.push(row);
        row = "";
        size = 0;
      }
      row += char;
      size += w;
    }
    result.push(row);
  }
  return result;
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// 每一頁為一張 JPEG，交叉參照表使用實際位元組位移。
export function learningPDF(title, paragraphs) {
  const ctx = canvas(1190, 1684);
  ctx.font = "30px sans-serif";
  const rows = wrap(ctx, paragraphs.join("\n\n"), 1020);
  const pages = Math.ceil(rows.length / 32);
  const parts = [],
    offsets = [0];
  let bytes = 0;
  function append(part) {
    if (typeof part === "string") part = new TextEncoder().encode(part);
    parts.push(part);
    bytes += part.length;
  }
  function object(id, body, stream) {
    offsets[id] = bytes;
    append(id + " 0 obj\n<< " + body);
    if (stream) {
      append(" /Length " + stream.length + " >>\nstream\n");
      append(stream);
      append("\nendstream");
    } else append(" >>");
    append("\nendobj\n");
  }
  append("%PDF-1.4\n");
  object(1, "/Type /Catalog /Pages 2 0 R");
  object(
    2,
    "/Type /Pages /Count " +
      pages +
      " /Kids [" +
      Array.from({ length: pages }, (_, i) => 3 + i * 3 + " 0 R").join(" ") +
      "]",
  );
  for (let i = 0; i < pages; i++) {
    const id = 3 + i * 3;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 1190, 1684);
    ctx.fillStyle = "#21235b";
    ctx.fillRect(0, 0, 1190, 194);
    ctx.fillStyle = "#8ee9ff";
    ctx.font = "bold 28px sans-serif";
    ctx.fillText("FocusFlow AI   /   學習紀錄", 80, 70);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 42px sans-serif";
    ctx.fillText(title, 80, 144, 1020);
    ctx.fillStyle = "#202851";
    ctx.font = "30px sans-serif";
    rows
      .slice(i * 32, (i + 1) * 32)
      .forEach((line, n) => ctx.fillText(line, 80, 258 + 42 * n, 1020));
    ctx.fillStyle = "#554be0";
    ctx.fillText(i + 1 + " / " + pages, 80, 1630);
    const jpeg = Uint8Array.from(
      atob(ctx.canvas.toDataURL("image/jpeg", 0.92).split(",")[1]),
      (ch) => ch.charCodeAt(0),
    );
    object(
      id,
      "/Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im " +
        (id + 2) +
        " 0 R >> >> /Contents " +
        (id + 1) +
        " 0 R",
    );
    object(
      id + 1,
      "",
      new TextEncoder().encode("q 595 0 0 842 0 0 cm /Im Do Q"),
    );
    object(
      id + 2,
      "/Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode",
      jpeg,
    );
  }
  const xref = bytes;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  for (const offset of offsets.slice(1))
    append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(
    "trailer\n<< /Size " +
      offsets.length +
      " /Root 1 0 R >>\nstartxref\n" +
      xref +
      "\n%%EOF",
  );
  download(
    new Blob(parts, { type: "application/pdf" }),
    "FocusFlow-學習紀錄.pdf",
  );
}

export async function recordLesson(panel, title, text, seconds, voice) {
  const mime = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find(
    (type) => window.MediaRecorder?.isTypeSupported(type),
  );
  if (!mime || !HTMLCanvasElement.prototype.captureStream)
    throw Error("此瀏覽器不支援短片錄製，請使用新版 Chrome。");
  const ctx = canvas(540, 960);
  ctx.font = "bold 35px sans-serif";
  const rows = wrap(ctx, text.trim(), 430).filter((line) => line.trim());
  if (!rows.length || rows.length > Math.floor(seconds / 2) * 5)
    throw Error("請填寫腳本，每兩秒最多五行，過長時請精簡或延長短片。");
  const cards = [];
  for (let i = 0; i < rows.length; i += 5) cards.push(rows.slice(i, i + 5));
  const stream = ctx.canvas.captureStream(24);
  const button = panel.querySelector("button"),
    status = panel.querySelector("[role=status]");
  let audio,
    frame,
    source,
    recorder,
    cancelled = false;
  button.disabled = true;
  try {
    if (voice) {
      if (voice.size > 12000000 || !voice.type.startsWith("audio/"))
        throw Error("請選擇小於 12 MB 的配音檔。");
      audio = new AudioContext();
      await audio.resume();
      source = audio.createBufferSource();
      source.buffer = await audio.decodeAudioData(await voice.arrayBuffer());
      const dest = audio.createMediaStreamDestination();
      source.connect(dest);
      stream.addTrack(dest.stream.getAudioTracks()[0]);
    }
    const data = [];
    recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: 1600000,
    });
    recorder.ondataavailable = (e) => {
      if (e.data.size) data.push(e.data);
    };
    const done = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = reject;
    });
    const start = performance.now();
    function draw() {
      const p = Math.min(1, (performance.now() - start) / (seconds * 1000));
      const idx = Math.min(cards.length - 1, Math.floor(p * cards.length));
      const g = ctx.createLinearGradient(0, 0, 540, 960);
      g.addColorStop(0, "#12173e");
      g.addColorStop(1, "#493bc0");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 540, 960);
      ctx.fillStyle = "#635be855";
      ctx.beginPath();
      ctx.arc(500, 200 + 80 * Math.sin(10 * p), 215, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#8ef3fe";
      ctx.font = "bold 26px sans-serif";
      ctx.fillText("FocusFlow AI    /    重點速讀", 46, 106);
      ctx.font = "bold 30px sans-serif";
      ctx.fillStyle = "white";
      ctx.fillText(title, 46, 185, 440);
      ctx.font = "bold 35px sans-serif";
      cards[idx].forEach((line, n) =>
        ctx.fillText(line, 46, 420 + n * 54, 440),
      );
      ctx.font = "24px sans-serif";
      ctx.fillText(idx + 1 + " / " + cards.length, 46, 818);
      ctx.fillStyle = "#ffffff45";
      ctx.fillRect(46, 848, 448, 8);
      ctx.fillStyle = "#8ef3fe";
      ctx.fillRect(46, 848, 448 * p, 8);
      status.textContent =
        "正在製作 " + Math.floor(100 * p) + "% · 請留在這個分頁";
      if (p < 1 && panel.isConnected) frame = requestAnimationFrame(draw);
      else if (recorder.state === "recording") recorder.stop();
    }
    recorder.start();
    source?.start();
    draw();
    button.textContent = "取消錄製";
    button.disabled = false;
    button.onclick = () => {
      cancelled = true;
      if (recorder.state === "recording") recorder.stop();
    };
    await done;
    if (cancelled || !panel.isConnected) {
      status.textContent = "已取消";
      return;
    }
    if (!data.length) throw Error("沒有錄到影片。");
    const url = URL.createObjectURL(
      new Blob(data, { type: mime.split(";")[0] }),
    );
    const video = panel.querySelector("video"),
      link = panel.querySelector("a");
    if (video.src) URL.revokeObjectURL(video.src);
    video.src = link.href = url;
    link.download =
      "FocusFlow-教學短片." + (mime.startsWith("video/mp4") ? "mp4" : "webm");
    video.hidden = link.hidden = false;
    status.textContent = "短片已完成，請預覽後下載。";
  } finally {
    cancelAnimationFrame(frame);
    stream.getTracks().forEach((t) => t.stop());
    await audio?.close();
    button.disabled = false;
    button.textContent = "製作直式短片";
  }
}
