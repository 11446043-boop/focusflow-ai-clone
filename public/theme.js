function preference(k, v) {
  try {
    if (v !== undefined) localStorage.setItem("ff-" + k, v);
    return localStorage.getItem("ff-" + k);
  } catch {
    return null;
  }
}
document.documentElement.dataset.theme =
  preference("theme") === "dark" ? "dark" : "light";
document.documentElement.classList.toggle(
  "compact",
  preference("nav") === "compact",
);
