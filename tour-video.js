// Public metadata: oEmbed needs no API key. Official caption download is opt-in,
// only for explicitly licensed, publicly visible videos the configured owner can edit.
import { rateLimit } from "express-rate-limit";
import { readCues } from "./tour/youtube.js";

const validId = (id) => typeof id === "string" && /^[A-Za-z0-9_-]{11}$/.test(id);
const text = (v, max) => typeof v === "string" ? v.trim().slice(0, max) : "";
async function bounded(response, max) {
  if (!response.ok) throw Error("upstream");
  if (!response.body) throw Error("empty");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, result = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > max) throw Error("too large");
      result += decoder.decode(value, { stream: true });
    }
    return result + decoder.decode();
  } finally { await reader.cancel().catch(() => {}); }
}

export async function videoInfo(id, { env = process.env, videoRequest = fetch } = {}) {
  if (!validId(id)) throw Error("invalid");
  const watch = "https://www.youtube.com/watch?v=" + id;
  const out = { title:"", author:"", cues:[], captionStatus:"manual" };
  try {
    const res = await videoRequest("https://www.youtube.com/oembed?" + new URLSearchParams({url:watch,format:"json"}), {
      redirect:"error", signal:AbortSignal.timeout(5500),
    });
    const info = JSON.parse(await bounded(res, 32768));
    out.title = text(info.title, 200);
    out.author = text(info.author_name, 100);
  } catch { /* metadata failure must not prevent playback */ }
  // YouTube's captions.download requires OAuth permissions to edit the captions.
  // No scraping or proxy evasion; never call the owner API on arbitrary user IDs.
  const permitted = (env.TOUR_PUBLIC_CAPTION_IDS || "").split(",").map(s => s.trim());
  const token = env.TOUR_YOUTUBE_CAPTION_TOKEN?.trim();
  if (!token || !permitted.includes(id)) return out;
  const get = async (path, limit = 32768) => bounded(
    await videoRequest("https://www.googleapis.com/youtube/v3/" + path, {
      headers:{Authorization:"Bearer " + token}, redirect:"error", signal:AbortSignal.timeout(5500),
    }), limit);
  try {
    const item = JSON.parse(await get("videos?" + new URLSearchParams({part:"snippet,status",id}))).items?.[0];
    if (item?.id !== id || item.status?.privacyStatus !== "public") return out;
    out.title ||= text(item.snippet?.title, 200);
    out.author ||= text(item.snippet?.channelTitle, 100);
    const tracks = JSON.parse(await get("captions?" + new URLSearchParams({part:"snippet",videoId:id}))).items;
    const usable = (Array.isArray(tracks) ? tracks : []).filter(t => t.snippet?.videoId === id &&
      !t.snippet.isDraft && t.snippet.status === "serving" && typeof t.id === "string" &&
      /^[A-Za-z0-9_-]{1,200}$/.test(t.id));
    const track = usable.find(t => /^zh(?:-|$)/i.test(t.snippet.language)) || usable[0];
    if (!track) return out;
    const raw = await get("captions/" + encodeURIComponent(track.id) + "?tfmt=vtt", 250000);
    out.cues = readCues(raw);
    out.captionStatus = "official";
  } catch { out.captionStatus = "unavailable"; }
  return out;
}
export function mountVideo(app, options) {
  const limited = rateLimit({ windowMs:60000, limit:12, standardHeaders:"draft-8", legacyHeaders:false,
    message:{error:"影片資訊查詢太頻繁，請稍後再試。"} });
  app.get("/api/tour/video/:id", limited, async (req,res) => {
    res.set("Cache-Control","no-store");
    if (req.get("x-focusflow") !== "tour" ||
      (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin"))
      return res.status(403).json({error:"請從本站操作。"});
    if (!validId(req.params.id)) return res.status(400).json({error:"影片 ID 無效。"});
    res.json(await videoInfo(req.params.id, options));
  });
}
