// 僅接受可驗證的 YouTube 影片識別碼，不轉送原始網址及私人參數。
export function youtubeId(raw) {
  let u;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port
  )
    return null;
  const host = u.hostname.replace(/^www\./, "");
  let id;
  if (host === "youtu.be") id = u.pathname.slice(1);
  else if (
    [
      "youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtube-nocookie.com",
    ].includes(host)
  ) {
    if (u.pathname === "/watch") id = u.searchParams.get("v");
    else id = u.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)\/?$/)?.[1];
  }
  return typeof id === "string" && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}
export function embedUrl(id, time = 0, autoplay = false) {
  if (!/^[\w-]{11}$/.test(id) || !Number.isFinite(time) || time < 0)
    throw Error("影片或時間無效。");
  return (
    "https://www.youtube-nocookie.com/embed/" +
    id +
    "?playsinline=1&cc_load_policy=1&start=" +
    Math.floor(time) +
    "&autoplay=" +
    Number(autoplay)
  );
}
function seconds(value) {
  const m = value.match(
    /^(?:(\d{1,2}):)?(\d{1,4}):([0-5]\d)(?:[.,](\d{1,3}))?$/,
  );
  if (!m || (m[1] && +m[2] >= 60)) throw Error("請檢查字幕的時、分、秒格式。");
  return (
    (+m[1] || 0) * 3600 +
    Number(m[2]) * 60 +
    Number(m[3]) +
    Number("0." + (m[4] || 0))
  );
}
export function readCues(raw) {
  if (typeof raw !== "string" || raw.length > 250000)
    throw Error("字幕內容超過 25 萬字。");
  const text = raw.trim().replace(/\r\n?/g, "\n");
  const cues = [];
  function add(t, line) {
    const plain = line.replace(/<[^>\n]*>/g, "").trim();
    const last = cues.at(-1);
    if (!plain || t >= 600000 || t < last?.t || plain.length > 6000)
      throw Error("字幕不可空白、超長或時間倒序。");
    if (last?.t === t) {
      if (last.text.length + plain.length >= 6000)
        throw Error("單一時間的字幕過長。");
      last.text += " " + plain;
    } else cues.push({ t, text: plain });
  }
  if (text.includes("-->") || text.startsWith("WEBVTT")) {
    for (const block of text.split(/\n[ \t]*\n+/)) {
      const lines = block.trim().split("\n");
      if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(lines[0])) continue;
      if (!lines[0].includes("-->")) lines.shift();
      const m = lines.shift()?.match(/^\s*(\S+)\s+-->\s+(\S+)/);
      if (!m || seconds(m[1]) >= seconds(m[2]))
        throw Error("字幕時間區間有誤，請使用 SRT 或 WebVTT。");
      add(seconds(m[1]), lines.join(" "));
    }
  } else {
    let time,
      words = [];
    for (const line of text.split("\n")) {
      const m = line
        .trim()
        .match(/^((?:\d{1,2}:)?\d{1,4}:\d\d(?:[.,]\d{1,3})?)(?:\s+(.*))?$/);
      if (m) {
        if (time !== undefined) add(time, words.join(" "));
        time = seconds(m[1]);
        words = [m[2] || ""];
      } else if (line.trim()) {
        if (time === undefined)
          throw Error("請保留逐字稿的時間標記，例如 00:08 外鍵。");
        words.push(line.trim());
      }
    }
    if (time !== undefined) add(time, words.join(" "));
  }
  if (!cues.length || cues.length > 2000)
    throw Error("請提供 1 至 2000 段有時間的字幕。");
  return cues;
}
// 長片可分次分析，避免截斷字幕或把未選取的內容送往雲端。
export function chunks(cues) {
  const groups = [];
  let length = 0;
  for (const cue of cues) {
    if (
      !groups.length ||
      groups.at(-1).length >= 100 ||
      length + cue.text.length > 6000
    ) {
      length = 0;
      groups.push([]);
    }
    groups.at(-1).push(cue);
    length += cue.text.length;
  }
  return groups;
}
