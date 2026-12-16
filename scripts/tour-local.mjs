import { spawn } from "node:child_process";
import { app } from "../tour-app.js";
const server = app.listen(0, "127.0.0.1", () => {
  const url = "http://127.0.0.1:" + server.address().port;
  console.log("FocusFlow AI 免登入展示站", url);
  if (process.platform === "win32")
    spawn("explorer.exe", [url], { stdio: "ignore" }).on("error", () =>
      console.log("請手動開啟上方網址"),
    );
});
