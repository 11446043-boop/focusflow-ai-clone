import pg from "pg";

// 只允許 Neon 的傳輸安全參數，不能用查詢字串覆寫主機、帳號或資料庫。
export function showcaseURL(raw) {
  const u = new URL(raw);
  if (
    !["postgres:", "postgresql:"].includes(u.protocol) ||
    !u.hostname ||
    u.hostname.includes("%") ||
    !u.username ||
    !u.password ||
    u.hash ||
    u.pathname != "/focusflow_showcase"
  )
    throw Error();
  const allowed = new Map([
    ["sslmode", ["require", "verify-full"]],
    ["channel_binding", ["require", "prefer"]],
  ]);
  for (const [k, v] of u.searchParams) {
    if (!allowed.get(k)?.includes(v) || u.searchParams.getAll(k).length !== 1)
      throw Error();
  }
  if (u.search || !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))
    u.searchParams.set("sslmode", "verify-full");
  return u;
}

function bindingError() {
  return Object.assign(Error("需要通道綁定"), { code: "FF_BINDING" });
}

// pg 8 的 enableChannelBinding 只代表優先使用 PLUS。明確要求時禁止降級，
// 並在連線池每次建立實體連線時確認認證完成。升級 pg 時需重跑 TLS 整合測試。
class BoundClient extends pg.Client {
  _deny() {
    this.connection.stream.destroy(bindingError());
  }
  _handleAuthCleartextPassword() {
    this._deny();
  }
  _handleAuthMD5Password() {
    this._deny();
  }
  _handleAuthSASL(msg) {
    if (
      !msg.mechanisms.includes("SCRAM-SHA-256-PLUS") ||
      !this.connection.stream.authorized
    )
      return this._deny();
    super._handleAuthSASL(msg);
  }
  _handleAuthSASLFinal(msg) {
    if (this.saslSession?.mechanism !== "SCRAM-SHA-256-PLUS")
      return this._deny();
    super._handleAuthSASLFinal(msg);
    this.bound = this.saslSession === null;
  }
}
export function showcasePool(raw) {
  const u = showcaseURL(raw);
  const required = u.searchParams.get("channel_binding") === "require";
  const tls = u.searchParams.has("sslmode");
  u.search = "";
  // 不送 statement_timeout 啟動參數，避免交易模式的連線池拒絕。
  return {
    connectionString: u.href,
    ssl: tls ? { rejectUnauthorized: true } : false,
    enableChannelBinding: tls,
    max: 4,
    connectionTimeoutMillis: 20000,
    query_timeout: 30000,
    ...(required
      ? {
          Client: BoundClient,
          onConnect(client) {
            if (!client.bound) throw bindingError();
          },
        }
      : {}),
  };
}

export function checkSecrets(secrets, min) {
  if (
    secrets.some(
      (s) =>
        typeof s !== "string" ||
        s.length < min ||
        s.length > 128 ||
        !/^[!-~]+$/.test(s),
    ) ||
    new Set(secrets).size !== secrets.length
  )
    throw Error();
}
const hints = new Map([
  ["28P01", "資料庫帳號或密碼不符"],
  ["3D000", "找不到指定資料庫"],
  ["42501", "資料庫權限不足"],
  ["FF_BINDING", "無法完成通道綁定，請使用支援的直接連線"],
  ["ENOTFOUND", "主機名稱無法解析"],
  ["ECONNREFUSED", "資料庫拒絕連線"],
  ["ETIMEDOUT", "連線逾時"],
  ["ERR_TLS_CERT_ALTNAME_INVALID", "TLS 主機名稱不符"],
  ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "無法驗證 TLS 憑證"],
  ["SELF_SIGNED_CERT_IN_CHAIN", "憑證鏈不受信任"],
  ["DEPTH_ZERO_SELF_SIGNED_CERT", "不受信任的自簽憑證"],
  ["0A000", "資料庫不支援要求的功能"],
  ["EADDRINUSE", "連接埠已被占用"],
]);
export function failure(stage, e) {
  const code = e?.code;
  return (
    "[展示站] 啟動失敗｜" +
    stage +
    (hints.has(code) ? "｜" + code + " " + hints.get(code) : "")
  );
}
