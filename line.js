import { enabled } from "./showcase.js";
import {
  randomBytes,
  createHmac,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { requireOK } from "./media.js";
const hash = (s) => createHash("sha256").update(s).digest("hex");
export function signed(raw, key, sig) {
  const expected = createHmac("sha256", key).update(raw).digest();
  const got = Buffer.from(sig || "", "base64");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
export function line(app, db, auth, query) {
  app.post("/api/link", auth("student"), async (req, res) => {
    const { LINE_SECRET: key, LINE_TOKEN: token, APP_URL: base } = process.env;
    const uid = req.user.id;
    if (req.body.unlink) {
      await db.query(
        "UPDATE ff_line SET identity_hash=NULL,pin=NULL,course=NULL WHERE uid=$1",
        [uid],
      );
      return res.json({ message: "已解除連結" });
    }
    requireOK(
      (await enabled(db, "line")) &&
        key &&
        token &&
        base?.startsWith("https://"),
      "尚未設定 LINE 服務",
      503,
    );
    const code = randomBytes(10).toString("hex");
    await db.query(
      "INSERT INTO ff_line(uid,pin,expires) VALUES($1,$2,now()+interval '5 minutes') ON CONFLICT(uid) DO UPDATE SET pin=excluded.pin,expires=excluded.expires",
      [uid, hash(code)],
    );
    res.json({
      message: "五分鐘內私訊官方帳號，請勿分享此碼。送出以下文字：綁定 " + code,
    });
  });
  app.post("/line/webhook", async (req, res) => {
    const { LINE_SECRET: key, LINE_TOKEN: token, APP_URL: base } = process.env;
    requireOK(
      key &&
        token &&
        base?.startsWith("https://") &&
        req.raw &&
        signed(req.raw, key, req.get("x-line-signature")) &&
        (await enabled(db, "line")),
      "無效簽章",
      403,
    );
    requireOK(Array.isArray(req.body.events), "事件格式錯誤");
    for (const e of req.body.events) {
      if (
        e.source?.type !== "user" ||
        !e.source.userId ||
        e.message?.type !== "text" ||
        !e.webhookEventId ||
        !e.replyToken
      )
        continue;
      if (
        !(
          await db.query(
            "INSERT INTO ff_events(id) VALUES($1) ON CONFLICT DO NOTHING RETURNING id",
            [e.webhookEventId],
          )
        ).rows.length
      )
        continue;
      const who = hash(e.source.userId),
        text = e.message.text.trim();
      let reply;
      try {
        if (text.startsWith("綁定 ")) {
          const r = await db.query(
            "UPDATE ff_line SET identity_hash=$1,pin=NULL,course=NULL FROM ff_users u WHERE uid=u.id AND u.active AND u.role='student' AND pin=$2 AND expires>now() RETURNING uid",
            [who, hash(text.slice(3))],
          );
          reply = r.rows.length
            ? "綁定成功，輸入「課程」選課"
            : "代碼無效或已過期";
        } else {
          const user = (
            await db.query(
              "SELECT u.id,u.role,l.course FROM ff_line l JOIN ff_users u ON l.uid=u.id WHERE identity_hash=$1 AND u.active AND u.role='student'",
              [who],
            )
          ).rows[0];
          requireOK(user, "請至個人中心綁定帳號");
          const courses = (
            await db.query(
              "SELECT c.id,c.code,c.name FROM ff_courses c JOIN ff_enrollments e ON c.id=e.course WHERE student=$1 AND status='active' AND published AND NOT archived",
              [user.id],
            )
          ).rows;
          const selected = courses.find((c) => "選課 " + c.code === text);
          if (selected) {
            await db.query(
              "UPDATE ff_line SET course=$1 WHERE identity_hash=$2",
              [selected.id, who],
            );
            reply = "已選擇 " + selected.name + "，請輸入問題";
          } else if (
            text === "課程" ||
            !courses.some((c) => c.id === user.course)
          )
            reply =
              courses.map((c) => c.name + " → 選課 " + c.code).join("\n") ||
              "目前沒有課程";
          else {
            let result;
            await query(
              {
                params: { id: user.course },
                body: { question: text },
                method: "POST",
                user,
              },
              {
                json: (v) => {
                  result = v;
                },
              },
            );
            const contents = [
              {
                type: "text",
                wrap: true,
                text: (
                  (result.generated ? "AI 回答｜" : "教材檢索｜") +
                  result.answer
                ).slice(0, 1000),
              },
            ];
            for (const s of result.sources.slice(0, 2)) {
              const uri = new URL(base);
              uri.hash = "lesson=" + [user.course, s.video, s.start].join("/");
              contents.push(
                { type: "text", text: s.text.slice(0, 180), wrap: true },
                {
                  type: "button",
                  action: {
                    type: "uri",
                    label: (s.start + " 秒 " + s.title).slice(0, 19),
                    uri: uri.href,
                  },
                },
              );
            }
            reply = {
              type: "flex",
              altText: "課程助教回覆",
              contents: {
                type: "bubble",
                body: { type: "box", layout: "vertical", contents },
              },
            };
          }
        }
      } catch (err) {
        reply = err.publicMessage || "無法處理，請重新確認綁定與修課資格";
      }
      try {
        const r = await fetch("https://api.line.me/v2/bot/message/reply", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            replyToken: e.replyToken,
            messages: [
              typeof reply === "string"
                ? { type: "text", text: reply.slice(0, 4900) }
                : reply,
            ],
          }),
          signal: AbortSignal.timeout(10000),
        });
        requireOK(r.ok, "LINE 回覆失敗", 503);
      } catch (err) {
        await db.query("DELETE FROM ff_events WHERE id=$1", [e.webhookEventId]);
        throw err;
      }
    }
    res.json({ ok: true });
  });
}
