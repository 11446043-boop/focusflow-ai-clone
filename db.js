import fs from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { open, validate } from "./storage.js";

const digest = (text) => createHash("sha256").update(text).digest("hex");

export function backup(text, dir = "backups") {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = resolve(dir, randomUUID() + ".json");
  fs.writeFileSync(
    file,
    JSON.stringify({ version: 1, sha256: digest(text), text }),
    { flag: "wx", mode: 0o600, flush: true },
  );
  return file;
}

export async function transfer(store, action, file, dir) {
  if (action === "migrate" && store.migrate) return store.migrate();
  if (action === "backup")
    return backup(JSON.stringify(await store.all()), dir);
  if (!["import", "restore"].includes(action) || !file)
    throw Error("請指定操作和來源檔案");
  let text = fs.readFileSync(file, "utf8");
  if (action === "restore") {
    const b = JSON.parse(text);
    if (b.version !== 1 || digest(b.text) !== b.sha256)
      throw Error("備份驗證失敗");
    text = b.text;
  } else {
    if (!store.migrate) throw Error("匯入需要資料庫");
    console.log("原檔備份", backup(text, dir));
  }
  const data = validate(JSON.parse(text));
  await store.put(data);
  return "已核對影片數量 " + Object.keys(data).length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let store;
  try {
    store = open();
    console.log(
      (await transfer(store, ...process.argv.slice(2, 4))) ?? "遷移完成",
    );
  } catch (e) {
    console.error(
      e.status === 409
        ? "影片內容衝突，已取消整批寫入"
        : "操作失敗，請檢查連線、資料格式、備份校驗碼或遷移版本",
    );
    process.exitCode = 1;
  } finally {
    await store?.close();
  }
}
