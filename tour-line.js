import {
  createHash,
  randomBytes,
  createHmac,
  createCipheriv,
  createDecipheriv,
  timingSafeEqual,
} from "node:crypto";
import { parseCookie } from "cookie";
import { builtins } from "./tour-ai.js";
const random = () => randomBytes(32).toString("base64url");
const hash = (s) => createHash("sha256").update(s).digest("base64url");
const cookie = (req, name) =>
  parseCookie(req.headers.cookie || "")["__Host-" + name];
const flags = { httpOnly: true, secure: true, sameSite: "lax", path: "/" };
const loginHost = "https://api.line.me/oauth2/v2.1/";
const loginWindow = 10 * 60 * 1000;
// 只記錄固定分類與 HTTP 狀態，不記錄授權碼、憑證、Cookie 或 LINE 使用者資料。
const lineFailure = (reason) => Object.assign(new Error("LINE login failed"), { reason });
function validBase(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.origin === value;
  } catch {
    return false;
  }
}
// 所有狀態均只在單一展示程序內有效，不接觸正式帳號資料。
export function mountLine(
  app,
  tutor,
  raw,
  { env = process.env, request = fetch, now = Date.now } = {},
) {
  const {
    LINE_SECRET: key,
    LINE_TOKEN: token,
  } = env;
  const base = String(env.TOUR_URL || "").trim().replace(/\/$/, ""),
    id = String(env.LINE_LOGIN_ID || "").trim(),
    secret = String(env.LINE_LOGIN_SECRET || "").trim();
  const login = Boolean(validBase(base) && id && secret);
  const messaging = Boolean(login && key && token);
  const callback = base + "/tour/line/callback";
  const pending = new Map(),
    used = new Map(),
    linked = new Map(),
    seen = new Map();
  // 將短效登入狀態加密並綁定 state，Render 重啟後亦可安全完成回呼。
  const flowKey = createHmac("sha256", secret).update("focusflow-line-flow-v1").digest();
  function seal(state, flow) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", flowKey, iv);
    cipher.setAAD(Buffer.from(state));
    const body = Buffer.concat([cipher.update(JSON.stringify(flow), "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
  }
  function unseal(state, value) {
    if (!value || value.length > 1024) return null;
    try {
      const raw = Buffer.from(value, "base64url");
      const decipher = createDecipheriv("aes-256-gcm", flowKey, raw.subarray(0, 12));
      decipher.setAAD(Buffer.from(state));
      decipher.setAuthTag(raw.subarray(12, 28));
      const flow = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
      return typeof flow.nonce === "string" && typeof flow.verifier === "string" && Number.isFinite(flow.expires) ? flow : null;
    } catch { return null; }
  }
  function clean(map) {
    for (const [k, v] of map) if (v.expires <= now()) map.delete(k);
  }
  function current(req) {
    clean(linked);
    return linked.get(cookie(req, "tour-session"));
  }
  app.get("/api/tour/status", (req, res) =>
    res.set("Cache-Control", "no-store").json({
      gemini: tutor.ready,
      login,
      messaging,
      linked: !!current(req),
    }),
  );
  if (!login) return;
  app.use("/tour/line", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.get("/tour/line/start", (req, res) => {
    clean(pending);
    if (pending.size >= 500)
      return res.status(429).send("登入人數較多，請稍後再試。");
    const state = randomBytes(32).toString("hex"),
      nonce = randomBytes(32).toString("hex"),
      verifier = random();
    const flow = { nonce, verifier, expires: now() + loginWindow };
    pending.set(state, { expires: flow.expires });
    res.cookie("__Host-tour-flow-" + state, seal(state, flow), { ...flags, maxAge: loginWindow });
    const params = new URLSearchParams({
      response_type: "code",
      client_id: id,
      redirect_uri: callback,
      state,
      scope: "openid",
      nonce,
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
    });
    res.redirect("https://access.line.me/oauth2/v2.1/authorize?" + params);
  });
  async function exchange(path, fields) {
    let r;
    try {
      r = await request(loginHost + path, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams(fields),
        signal: AbortSignal.timeout(15000),
      });
    } catch { throw lineFailure(path + "-network"); }
    if (!r.ok) {
      const response = await r.json().catch(() => ({}));
      const kind = ["invalid_client", "invalid_grant", "invalid_request", "unauthorized_client"].includes(response?.error) ? response.error : "http-" + r.status;
      throw lineFailure(path + "-" + kind);
    }
    try { return await r.json(); } catch { throw lineFailure(path + "-response"); }
  }
  app.get("/tour/line/callback", async (req, res) => {
    const { state, code } = req.query;
    const fail = (reason) => {
      console.warn("[LINE Login] " + reason);
      return res.redirect("/#line-error/" + reason);
    };
    if (typeof state !== "string" || !/^[a-f0-9]{64}$/.test(state)) return fail("state");
    clean(used);
    if (used.has(state)) return fail("used");
    const flow = unseal(state, cookie(req, "tour-flow-" + state));
    if (!flow) return fail("state");
    pending.delete(state);
    res.clearCookie("__Host-tour-flow-" + state, flags);
    if (flow.expires <= now()) return fail("expired");
    if (req.query.error || typeof code !== "string" || !code) return fail("authorization");
    if (used.size >= 5000) return fail("busy");
    used.set(state, { expires: flow.expires });
    try {
      const tokens = await exchange("token", {
        grant_type: "authorization_code",
        code,
        redirect_uri: callback,
        client_id: id,
        client_secret: secret,
        code_verifier: flow.verifier,
      });
      if (typeof tokens?.id_token !== "string" || !tokens.id_token) return fail("token-response");
      const claim = await exchange("verify", {
        id_token: tokens.id_token,
        client_id: id,
        nonce: flow.nonce,
      });
      if (
        claim.iss !== "https://access.line.me" ||
        claim.aud !== id ||
        claim.nonce !== flow.nonce ||
        !(claim.exp * 1000 > now()) ||
        !claim.sub
      )
        return fail("identity");
      const who = hash(claim.sub),
        sid = random();
      clean(linked);
      linked.delete(cookie(req, "tour-session"));
      for (const [k, s] of linked) if (s.who === who) linked.delete(k);
      if (linked.size >= 500) return fail("busy");
      linked.set(sid, { who, expires: now() + 3600000 });
      res.cookie("__Host-tour-session", sid, { ...flags, maxAge: 3600000 });
      res.redirect("/#line");
    } catch (error) {
      return fail(error?.reason || "unexpected");
    }
  });
  app.post("/tour/line/logout", (req, res) => {
    if (req.get("x-focusflow") !== "tour") return res.sendStatus(403);
    linked.delete(cookie(req, "tour-session"));
    res.clearCookie("__Host-tour-session", flags).sendStatus(204);
  });
  if (!messaging) return;
  app.post("/tour/line/webhook", raw, async (req, res) => {
    const sig = Buffer.from(req.get("x-line-signature") || "", "base64");
    if (
      !Buffer.isBuffer(req.body) ||
      sig.length !== 32 ||
      !timingSafeEqual(sig, createHmac("sha256", key).update(req.body).digest())
    )
      return res.sendStatus(403);
    const { events } = JSON.parse(req.body.toString()) || {};
    if (!Array.isArray(events)) return res.sendStatus(400);
    clean(seen);
    clean(linked);
    if (events.length > 100 || seen.size + events.length > 5000)
      return res.sendStatus(429);
    // 簽章通過後立即確認，避免模型等待時間使 LINE 重送整批事件。
    res.sendStatus(200);
    for (const e of events) {
      if (
        e?.source?.type !== "user" ||
        !e.source.userId ||
        e.message?.type !== "text" ||
        !e.replyToken ||
        !e.webhookEventId ||
        seen.has(e.webhookEventId) ||
        e.mode === "standby"
      )
        continue;

      seen.set(e.webhookEventId, { expires: now() + 3600000 });
      void respond(e).catch(() =>
        console.warn("LINE 回覆失敗，請確認權杖及網路。"),
      );
    }
  });
  async function respond(e) {
    const who = hash(e.source.userId),
      text = e.message.text.trim();
    let reply =
      "請先到展示站選擇 LINE 登入，再傳「提問 主鍵是什麼？」。問題將送至 Gemini，請勿提供個資。\n" +
      base +
      "/#line";
    const session = [...linked.values()].find(
      (s) => s.who === who && s.expires > now(),
    );
    if (session) {
      const pick = text.match(/^選片\s*([12])$/u);
      const choice = text.match(/^答案\s*([1-4])$/u);
      if (pick) {
        session.video = Number(pick[1]) - 1;
        delete session.quiz;
        reply =
          "已選擇「" +
          builtins[session.video].title +
          "」。可輸入「摘要」、「測驗」或「提問 加上問題」。";
      } else if (choice) {
        const q = session.quiz;
        const n = Number(choice[1]) - 1;
        if (!q) reply = "請先輸入「測驗」取得題目。";
        else if (n >= q.choices.length) reply = "請選擇題目中的選項編號。";
        else {
          reply =
            (q.correct === n
              ? "答對了！"
              : "再複習一次，正解是「" + q.choices[q.correct] + "」。") +
            "\n" +
            q.why +
            "\n" +
            q.link;
          delete session.quiz;
        }
      } else if (
        /^提問\s+\S/u.test(text) ||
        ["摘要", "測驗", "心智圖"].includes(text)
      ) {
        const task =
          { 摘要: "summary", 測驗: "quiz", 心智圖: "map" }[text] || "ask";
        const video = session.video;
        const body = {
          task,
          question: task === "ask" ? text.replace(/^提問\s+/u, "") : "",
        };
        if (video !== undefined || task !== "ask") {
          body.video = video ?? 0;
          body.scope = "current";
        }
        try {
          const result = await tutor.run(body, "line:" + who);
          if (
            ![...linked.values()].includes(session) ||
            session.expires <= now() ||
            video !== session.video
          )
            return;
          const link = (c) => base + "/#play/" + c.i + "/" + c.t;
          if (task === "quiz") {
            const q = result.items[0];
            session.quiz = { ...q, link: link(result.sources[q.source]) };
            reply =
              "Gemini 隨堂測驗｜" +
              q.question +
              "\n" +
              q.choices.map((c, i) => i + 1 + ". " + c).join("\n") +
              "\n請回覆「答案 1」等選項編號。";
          } else {
            const details =
              task === "map"
                ? result.items
                    .map((x) => "\n◆ " + x.topic + "\n" + x.points.join("、"))
                    .join("")
                : "";
            reply =
              "Gemini｜" +
              (result.answer + details).slice(0, 3500) +
              result.sources
                .slice(0, 3)
                .map(
                  (c) =>
                    "\n" +
                    builtins[c.i].title +
                    " · " +
                    c.t +
                    " 秒\n" +
                    link(c),
                )
                .join("");
          }
        } catch (err) {
          reply = err.message;
        }
      } else
        reply =
          "資料庫管理｜" +
          builtins.map((l, i) => "選片 " + (i + 1) + " " + l.title).join("\n") +
          "\n請輸入「選片 1」或「選片 2」。未選片時，提問搜尋全課，摘要、心智圖與測驗使用第一部。僅使用公開教材，雲端請求會送至 Gemini。";
    }
    const commands = session
      ? [
          "選片 1",
          "選片 2",
          "摘要",
          "心智圖",
          "測驗",
          ...(session.quiz
            ? session.quiz.choices.map((_, i) => "答案 " + (i + 1))
            : []),
        ]
      : [];
    const message = { type: "text", text: reply };
    if (commands.length)
      message.quickReply = {
        items: commands.map((text) => ({
          type: "action",
          action: { type: "message", text, label: text },
        })),
      };
    const response = await request("https://api.line.me/v2/bot/message/reply", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        replyToken: e.replyToken,
        messages: [message],
      }),
    });
    if (!response.ok) throw Error();
  }
}
