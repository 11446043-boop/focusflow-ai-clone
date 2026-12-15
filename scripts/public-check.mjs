// 僅供審核，任何模式均不發送 Git 物件、不修改遠端。
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const run = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
const git = (...args) => run("git", ...args);
const branch = "showcase/public-1.1";
const repo = "11446043-boop/focusflow-ai-clone";
const url = "https://github.com/" + repo + ".git";
try {
  assert.equal(git("branch", "--show-current"), branch);
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("rev-parse", "--is-shallow-repository"), "false");
  git("fsck", "--full");
  const identity = "FocusFlow AI <focusflow@example.invalid>";
  for (const s of git("log", "HEAD", "--format=%an <%ae>%n%cn <%ce>").split(
    "\n",
  ))
    assert.equal(s, identity);
  const objects = git("rev-list", "--objects", "HEAD");
  assert.ok(
    !/ (?:.*\/)?(?:\.env(?:\.(?!example$).*)?|[^/]+\.(?:pem|key|bundle|dump|zip)|(?:backups|data)\/.*)$/im.test(
      objects,
    ),
  );
  console.log("通過本機身分及路徑檢查。仍需複核內容與 Render 設定。");
  if (process.argv.includes("--remote")) {
    const info = JSON.parse(
      run(
        "gh",
        "repo",
        "view",
        repo,
        "--json",
        "nameWithOwner,visibility,defaultBranchRef",
      ),
    );
    assert.equal(info.nameWithOwner, repo);
    assert.equal(info.visibility, "PUBLIC");
    assert.equal(info.defaultBranchRef.name, "main");
    assert.equal(git("ls-remote", "--get-url", url), url);
    const out = git("ls-remote", "--heads", url, "main", branch);
    assert.equal(
      out,
      "1b528937bfe1a152314873f9d508cfd84e17a7fa\trefs/heads/main",
    );
    console.log(
      "原專案仍為 Public，main 符合檢查基準，展示分支尚未建立。未推送。",
    );
  }
} catch {
  console.error(
    "未通過檢查。確認目前是經審核的展示分支、工作區乾淨且具讀取權。遠端狀態若變更須重新評估。",
  );
  process.exitCode = 1;
}
