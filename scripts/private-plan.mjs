// 只檢查及列印指令，不執行推送。
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
function run(program, ...args) {
  return execFileSync(program, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}
const git = (...args) => run("git", ...args);
try {
  const repo = "11446043-boop/focusflow-ai-private-backup";
  const url = "https://github.com/" + repo + ".git";
  const base = "d5b9cf08eeabdc89c78fa6e8fc394f13d4183ea0";
  const branch = "deploy/showcase-1.1";
  assert.equal(git("rev-parse", "v1.1.0"), base);
  assert.equal(git("rev-parse", "refs/heads/feature/v1.1-showcase"), base);
  git("merge-base", "--is-ancestor", base, "refs/heads/" + branch);
  git("fsck", "--full");
  const refs = [
    branch,
    "feature/v1.1-showcase",
    "feature/phase-2-foundation",
    "feature/phase-3-auth",
    "feature/phase-4-courses",
    "feature/phase-5-ui-ux",
    "feature/phase-6-media",
    "work",
  ].map((name) => "refs/heads/" + name);
  refs.push(
    ...[
      "0.6.0",
      "0.7.0",
      "0.8.0",
      "0.9.0",
      "0.10.0",
      "0.11.0",
      "1.0.0",
      "1.1.0",
    ].map((t) => "refs/tags/v" + t),
  );
  for (const ref of refs)
    git("merge-base", "--is-ancestor", ref, "refs/heads/" + branch);
  assert.equal(git("ls-remote", "--get-url", url), url);
  console.log("本機版本與歷史核對完成，共 " + refs.length + " 個分支與標籤。");
  if (process.argv.includes("--verify-private")) {
    const info = JSON.parse(
      run(
        "gh",
        "repo",
        "view",
        repo,
        "--json",
        "nameWithOwner,visibility,isEmpty,viewerPermission",
      ),
    );
    assert.equal(info.nameWithOwner, repo);
    assert.equal(info.visibility, "PRIVATE");
    assert.equal(info.isEmpty, true);
    assert.equal(info.viewerPermission, "ADMIN");
    assert.equal(
      run(
        "gh",
        "api",
        "repos/" + repo + "/actions/permissions",
        "--jq",
        ".enabled",
      ),
      "false",
    );
    assert.equal(git("ls-remote", url), "");
    console.log(
      "確認私人空庫及停用 Actions。取得授權且確認未連動部署後，才可自行執行以下指令。",
    );
    console.log(
      "git push --atomic " + url + " " + refs.map((r) => r + ":" + r).join(" "),
    );
  }
} catch {
  console.error(
    "未通過檢查。請核對 Bundle、GitHub CLI 授權、目標私人空庫與 Actions 設定。未推送。",
  );
  process.exitCode = 1;
}
