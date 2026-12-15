import { open } from "./storage.js";
import { register } from "./accounts.js";
let db;
try {
  db = open();
  if (!db.transaction) throw Error();
  const {
    ADMIN_EMAIL: email,
    ADMIN_CODE: code,
    ADMIN_PASSWORD: password,
  } = process.env;
  await register(db, { email, code, password, name: "系統管理員" }, true);
  console.log("已建立首位管理員，請移除初始化用環境變數");
} catch (e) {
  console.error(e.publicMessage || "請確認資料庫連線、遷移版本及管理員設定");
  process.exitCode = 1;
} finally {
  await db?.close();
}
