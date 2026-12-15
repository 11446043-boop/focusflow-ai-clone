import { randomBytes } from "node:crypto";

export function config(env) {
  const prod = env.NODE_ENV === "production";
  const port = Number(env.PORT ?? 3000);
  if (
    !["development", "test", "production", undefined].includes(env.NODE_ENV) ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    ![undefined, "true", "false"].includes(env.DEMO_LOGIN) ||
    (prod && (!env.JWT_SECRET || env.DEMO_LOGIN === "true")) ||
    (env.JWT_SECRET !== undefined && env.JWT_SECRET.trim().length < 32) ||
    [env.EMBED_MODEL, env.GEN_MODEL].some(
      (m) => m !== undefined && !/^[\w.-]+$/.test(m),
    )
  ) {
    throw Error("請檢查執行環境、連接埠、登入密鑰、示範登入及模型設定");
  }
  return {
    port,
    secret: env.JWT_SECRET ?? randomBytes(32),
    demo: env.DEMO_LOGIN === "true",
  };
}
