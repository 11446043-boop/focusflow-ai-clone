import fs from "node:fs";
import path from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import pg from "pg";
import { showcasePool } from "./showcase-db.js";

export function validate(data) {
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error("影片資料格式錯誤");
  for (const [id, v] of Object.entries(data)) {
    if (
      !/^[\w-]{11}$/.test(id) ||
      v?.id !== id ||
      typeof v.title !== "string" ||
      !Array.isArray(v.segments) ||
      !v.segments.length
    )
      throw Error("影片紀錄不完整");
    for (const s of v.segments) {
      if (
        !Number.isFinite(s.start) ||
        !Number.isFinite(s.end) ||
        typeof s.text !== "string" ||
        (s.embedding !== undefined &&
          (!Array.isArray(s.embedding) ||
            s.embedding.length !== 768 ||
            !s.embedding.every(Number.isFinite)))
      )
        throw Error("片段或向量格式錯誤");
    }
  }
  return data;
}

function merge(data, incoming) {
  validate(incoming);
  for (const [id, v] of Object.entries(incoming)) {
    if (Object.hasOwn(data, id) && !isDeepStrictEqual(data[id], v)) {
      throw Object.assign(Error("已有不同內容的同名影片"), { status: 409 });
    }
  }
  return { ...data, ...incoming };
}

export function local(file) {
  function all() {
    try {
      return validate(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch (e) {
      if (e.code === "ENOENT") return {};
      throw e;
    }
  }
  all();
  return {
    all,
    health: all,
    list: () =>
      Object.values(all()).map((v) => ({
        id: v.id,
        title: v.title,
        segments: v.segments.length,
      })),
    get: (id) => all()[id],
    async put(data) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const lock = file + ".lock";
      const fd = fs.openSync(lock, "wx", 0o600);
      try {
        const next = merge(all(), data);
        const tmp = file + "." + randomUUID();
        fs.writeFileSync(tmp, JSON.stringify(next), {
          mode: 0o600,
          flag: "wx",
          flush: true,
        });
        fs.renameSync(tmp, file);
      } finally {
        fs.closeSync(fd);
        fs.unlinkSync(lock);
      }
    },
    async close() {},
  };
}

function postgres(client, outer) {
  async function transaction(work) {
    if (outer) return work(client);
    const c = await client.connect();
    try {
      await c.query("BEGIN");
      const result = await work(c);
      await c.query("COMMIT");
      return result;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  return {
    transaction,
    atomic: (work) => transaction((c) => work(postgres(c, true))),
    query: (sql, args) => client.query(sql, args),
    async migrate(report = () => {}) {
      for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) {
        report(version);
        const sql = fs.readFileSync(
          new URL(
            `./migrations/${String(version).padStart(3, "0")}.sql`,
            import.meta.url,
          ),
          "utf8",
        );
        const hash = createHash("sha256").update(sql).digest("hex");
        await transaction(async (c) => {
          await c.query(
            "CREATE TABLE IF NOT EXISTS ff_migrations(version integer PRIMARY KEY, checksum text NOT NULL)",
          );
          await c.query("LOCK TABLE ff_migrations IN EXCLUSIVE MODE");
          const { rows } = await c.query(
            "SELECT checksum FROM ff_migrations WHERE version=$1",
            [version],
          );
          if (rows.length) {
            if (rows[0].checksum !== hash) throw Error("遷移檔已變動");
            return;
          }
          for (const statement of sql.split(";"))
            if (statement.trim()) await c.query(statement);
          await c.query("INSERT INTO ff_migrations VALUES($1,$2)", [
            version,
            hash,
          ]);
        });
      }
    },
    health: () =>
      client.query(
        "SELECT embedding FROM ff_segments JOIN ff_videos ON video_id=id CROSS JOIN ff_users CROSS JOIN ff_courses CROSS JOIN ff_course_covers CROSS JOIN ff_subtitle_history CROSS JOIN ff_preferences LIMIT 0",
      ),
    async list() {
      const { rows } = await client.query(
        "SELECT id,payload->>'title' AS title,json_array_length(payload->'segments') AS segments FROM ff_videos",
      );
      return rows;
    },
    async all() {
      const { rows } = await client.query("SELECT id,payload FROM ff_videos");
      return validate(Object.fromEntries(rows.map((r) => [r.id, r.payload])));
    },
    async get(id) {
      return (
        await client.query("SELECT payload FROM ff_videos WHERE id=$1", [id])
      ).rows[0]?.payload;
    },
    async put(data, attach) {
      validate(data);
      await transaction(async (c) => {
        for (const [id, v] of Object.entries(data)) {
          const insert = await c.query(
            "INSERT INTO ff_videos VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id",
            [id, JSON.stringify(v)],
          );
          const saved = (
            await c.query("SELECT payload FROM ff_videos WHERE id=$1", [id])
          ).rows[0].payload;
          merge({ [id]: saved }, { [id]: v });
          if (!insert.rows.length) continue;
          await c.query(
            `INSERT INTO ff_segments
            SELECT id,(n-1)::integer,(s->>'embedding')::vector
            FROM ff_videos, json_array_elements(payload->'segments') WITH ORDINALITY AS a(s,n)
            WHERE id=$1`,
            [id],
          );
        }
        if (attach) await attach(c);
      });
    },
    async nearest(v, q, k) {
      const { rows } = await client.query(
        `SELECT position,1-(embedding <=> $2::vector) AS score
        FROM ff_segments WHERE video_id=$1 AND embedding IS NOT NULL
        ORDER BY embedding <=> $2::vector, position LIMIT $3`,
        [v.id, JSON.stringify(q), k],
      );
      return rows.map((r) => ({ s: v.segments[r.position], score: r.score }));
    },
    close: () => client.end(),
  };
}

export function open(env = process.env) {
  if (env.DATABASE_URL !== undefined) {
    let url;
    try {
      url = new URL(env.DATABASE_URL);
    } catch {
      throw Error("資料庫網址格式錯誤");
    }
    if (
      !["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname ||
      /^(disable|no-verify|allow|prefer)$/i.test(
        url.searchParams.get("sslmode"),
      )
    )
      throw Error("資料庫網址設定錯誤");
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
      url.searchParams.set("sslmode", "verify-full");
    }
    const pool = new pg.Pool(
      env.SHOWCASE_DATABASE_URL &&
        env.SHOWCASE_DATABASE_URL === env.DATABASE_URL
        ? showcasePool(env.DATABASE_URL)
        : {
            connectionString: url.href,
            max: env.NODE_ENV === "test" ? 1 : 10,
            connectionTimeoutMillis: 5000,
            statement_timeout: 15000,
          },
    );
    pool.on("error", () => console.error("資料庫連線中斷"));
    return postgres(pool);
  }
  if (env.NODE_ENV === "production") throw Error("正式環境需要資料庫");
  return local(env.DATA_FILE || "data/videos.json");
}
