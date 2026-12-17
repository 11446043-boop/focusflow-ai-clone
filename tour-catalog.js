import pg from "pg";
import { showcasePool } from "./showcase-db.js";
import { builtins } from "./tour-ai.js";
import { chunks } from "./tour/youtube.js";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import express from "express";

const initial = builtins.map(({ i, title }) => ({ id: i + 1, title }));
const isId = (n) => Number.isSafeInteger(n) && n > 0 && n <= 2147483647;
const unavailable = "公開課程暫時無法同步，請稍後再試。";
const missing = "找不到這部公開影片，可能已下架。請重新查看課程清單。";
class CatalogError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function assert(ok, msg = "請確認影片編號、標題、字幕及公開授權。") {
  if (!ok) throw new CatalogError(400, msg);
}
function validate({
  youtube,
  title,
  cues = [],
  confirmPublic,
  shareCaptions,
} = {}) {
  assert(
    confirmPublic === true &&
      typeof youtube === "string" &&
      /^[\w-]{11}$/.test(youtube),
  );
  assert(
    typeof title === "string" &&
      title.trim() &&
      title.length <= 200 &&
      !/[\x00-\x1f]/.test(title),
  );
  assert(
    Array.isArray(cues) &&
      cues.length <= 2000 &&
      (!cues.length || shareCaptions === true),
  );
  let total = 0,
    last = -1;
  const clean = cues.map((c) => {
    assert(
      Number.isFinite(c?.t) &&
        c.t >= 0 &&
        c.t > last &&
        c.t < 600000 &&
        typeof c.text === "string" &&
        c.text.trim() &&
        !c.text.includes("\0") &&
        c.text.length <= 6000,
    );
    last = c.t;
    total += c.text.length;
    assert(total <= 250000);
    return { t: c.t, text: c.text };
  });
  return [youtube, title.trim(), JSON.stringify(clean)];
}
export function catalogPool(raw) {
  const opts = showcasePool(raw);
  if (new URL(raw).username !== "ff_tour_catalog" || !opts.ssl)
    throw Error(unavailable);
  return {
    ...opts,
    max: 2,
    connectionTimeoutMillis: 5500,
    query_timeout: 5500,
  };
}
export function createCatalog({ env = process.env, catalogDB } = {}) {
  let pool = catalogDB;
  const configured = !!(pool || env.TOUR_CATALOG_DATABASE_URL);
  const allowed = new Set(
    (env.TOUR_PUBLISHER_HASHES || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^[\w-]{43}$/.test(s)),
  );
  function authorized(actor) {
    return !!actor && allowed.has(actor);
  }
  async function query(sql, args = []) {
    if (!configured) throw new CatalogError(503, "公開課程尚未啟用。");
    try {
      if (!pool) {
        pool = new pg.Pool(catalogPool(env.TOUR_CATALOG_DATABASE_URL));
        pool.on("error", () => console.warn("展示課程連線暫時中斷"));
      }
      return (await pool.query(sql, args)).rows;
    } catch (e) {
      if (e.code === "23505")
        throw new CatalogError(409, "這部影片已發布，請重新整理清單。");
      throw new CatalogError(503, unavailable);
    }
  }
  async function list() {
    if (!configured) return initial;
    return [
      ...initial,
      ...(await query(
        "SELECT id,title FROM public.ff_tour_catalog WHERE withdrawn_at IS NULL ORDER BY id DESC",
      )),
    ];
  }
  async function find(id, details = true) {
    if (!isId(id)) return null;
    if (id <= 2) return initial[id - 1];
    if (!configured) return null;
    const fields = details ? "id,title,youtube,cues" : "id,title";
    return (
      (
        await query(
          "SELECT " +
            fields +
            " FROM public.ff_tour_catalog WHERE id=$1 AND withdrawn_at IS NULL",
          [id],
        )
      )[0] || null
    );
  }
  async function publish(actor, data) {
    if (!authorized(actor)) throw new CatalogError(403, "需要課程管理權限。");
    return (
      await query(
        "INSERT INTO public.ff_tour_catalog(youtube,title,cues,published_by) VALUES ($1,$2,$3::jsonb,$4) RETURNING id,title",
        [...validate(data), actor],
      )
    )[0];
  }
  async function withdraw(actor, id) {
    if (!authorized(actor)) throw new CatalogError(403, "需要課程管理權限。");
    assert(isId(id) && id > 2);
    const [row] = await query(
      "UPDATE public.ff_tour_catalog SET withdrawn_at=now(),withdrawn_by=$2 WHERE id=$1 AND withdrawn_at IS NULL RETURNING id",
      [id, actor],
    );
    if (!row) throw new CatalogError(404, missing);
    return row;
  }
  return { configured, list, find, authorized, publish, withdraw };
}

// 網站和 LINE 都依資料庫的公開編號重建來源。絕不接受前端代填的影片或字幕。
export function courseTask(
  course,
  { task, question = "", duration = 30, part = 0, direct = false },
) {
  assert(
    course &&
      isId(course.id) &&
      Number.isInteger(part) &&
      part >= 0 &&
      typeof direct === "boolean",
  );
  const body = {
    task,
    question,
    duration,
    scope: "current",
    video: Math.min(course.id - 1, 2),
  };
  if (course.id > 2) {
    if (direct || !course.cues.length)
      body.youtube = { id: course.youtube, title: course.title };
    else {
      const cues = chunks(course.cues)[part];
      assert(cues, "請選擇有效的字幕段落。");
      body.extra = [{ title: course.title, cues }];
    }
  }
  return body;
}
export function mountCatalog(app, catalog, current, base, tutor) {
  const path = "/api/tour/catalog";
  const read = rateLimit({
    windowMs: 60000,
    limit: 90,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "課程查詢過於頻繁。" },
  });
  const write = rateLimit({
    windowMs: 60000,
    limit: 12,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "課程操作過於頻繁。" },
  });
  app.use(
    path,
    (_, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    read,
  );
  const route = (fn) => async (req, res) => {
    try {
      res.json(await fn(req));
    } catch (e) {
      const safe = e instanceof CatalogError;
      res
        .status(safe ? e.status : 503)
        .json({ error: safe ? e.message : unavailable });
    }
  };
  app.get(
    path,
    route(async (req) => ({
      courses: await catalog.list(),
      configured: catalog.configured,
      publisher: catalog.configured && catalog.authorized(current(req)?.who),
    })),
  );
  app.get(
    path + "/identity",
    route((req) => {
      const s = current(req);
      if (!s || req.get("x-focusflow") !== "tour")
        throw new CatalogError(403, "請先完成 LINE 登入。");
      return { identity: s.who };
    }),
  );
  app.get(
    path + "/:id",
    route(async (req) => {
      const row = await catalog.find(
        Number(req.params.id),
        req.query.check !== "1",
      );
      if (!row) throw new CatalogError(404, missing);
      return row;
    }),
  );
  const sameSite = (req, res, next) => {
    if (
      (base && req.get("origin") && req.get("origin") !== base) ||
      req.get("x-focusflow") !== "tour" ||
      !req.is("application/json") ||
      (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")
    )
      return res.status(403).json({ error: "請從本站操作。" });
    next();
  };
  app.post(
    path + "/:id/ai",
    sameSite,
    express.json({ limit: "4kb", inflate: false }),
    route(async (req) => {
      const id = Number(req.params.id);
      const row = await catalog.find(id);
      if (!row) throw new CatalogError(404, missing);
      assert(req.body?.consent === true);
      const body = courseTask(row, req.body);
      let result;
      try {
        result = await tutor.run(body, ipKeyGenerator(req.ip));
      } catch (e) {
        if (e.status) throw new CatalogError(e.status, e.message);
        throw e;
      }
      if (!(await catalog.find(id, false)))
        throw new CatalogError(404, missing);
      return result;
    }),
  );
  function manager(req, res, next) {
    if (
      !base ||
      req.get("origin") !== base ||
      !catalog.authorized(current(req)?.who)
    )
      return res
        .status(403)
        .json({ error: "只有經驗證且獲授權的課程管理者能操作。" });
    next();
  }
  app.post(
    path,
    sameSite,
    manager,
    write,
    express.json({ limit: "1mb", inflate: false }),
    route((req) => catalog.publish(current(req)?.who, req.body)),
  );
  app.post(
    path + "/:id/withdraw",
    sameSite,
    manager,
    write,
    route((req) => catalog.withdraw(current(req)?.who, Number(req.params.id))),
  );
}
