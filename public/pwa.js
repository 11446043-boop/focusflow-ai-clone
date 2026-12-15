let installer;
const install = document.getElementById("install");
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installer = e;
  install.hidden = false;
});
install.onclick = async () => {
  if (installer) {
    await installer.prompt();
    installer = null;
    install.hidden = true;
  }
};
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .catch(() => console.warn("離線提示無法啟用"));
window.addEventListener("offline", () => toast("已離線，請連上網路後再操作"));
window.addEventListener("online", () => toast("已重新連線"));
function dock() {
  const ids =
    user.role === "student"
      ? ["home", "courses", "learn", "profile"]
      : user.role === "teacher"
        ? ["home", "teach", "roster", "profile"]
        : ["home", "users", "teach", "profile"];
  document.getElementById("dock").innerHTML = formal
    ? ids
        .map((k) =>
          button(
            k,
            icon(items[k][0]) + items[k][1],
            k === page ? "current" : "",
          ),
        )
        .join("")
    : "";
}
