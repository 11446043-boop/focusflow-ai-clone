const path = "/api/tour/catalog";
export async function catalogRead(suffix = "", data) {
  const r = await fetch(path + suffix, {
    method: data ? "POST" : "GET",
    cache: "no-store",
    headers: {
      "X-FocusFlow": "tour",
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(12000),
  });
  const result = await r.json().catch(() => ({}));
  if (!r.ok)
    throw new Error(result.error || "無法完成同步，請重新整理後再試。");
  return result;
}
export async function catalogView(root, esc, toast) {
  root.innerHTML = '<p role="status">正在同步公開課程…</p>';
  try {
    const { courses, publisher, configured } = await catalogRead();
    if (!root.isConnected) return;
    root.innerHTML = `<div class="libraryHeader"><div><strong>網站 × LINE</strong><small>共 ${courses.length} 部 · ${configured ? "已更新公開清單" : "目前只提供內建教材"}</small></div><button id="refreshList">重新整理清單</button></div>
    <p>在 LINE 輸入「課程」即可查詢，使用影片編號選片。下架後編號不會重複使用。</p>
    <div class="grid">${courses
      .map(
        (
          c,
        ) => `<article class="catalogCard"><small>${c.id <= 2 ? "內建課程" : "YouTube 公開課程"} · 編號 ${c.id}</small>
    <h3>${esc(c.title)}</h3>
    <a class="primary" href="#course/${c.id}">觀看課程</a><small>LINE 指令　選片 ${c.id}</small>
    ${publisher && c.id > 2 ? `<button data-withdraw="${c.id}">下架課程</button>` : ""}</article>`,
      )
      .join("")}</div>`;
    for (const button of root.querySelectorAll("[data-withdraw]")) {
      button.onclick = async () => {
        const id = Number(button.dataset.withdraw);
        if (
          !confirm(
            "確定要從網站與 LINE 下架編號 " +
              id +
              " 的課程？下架後舊連結將失效。",
          )
        )
          return;
        button.disabled = true;
        try {
          await catalogRead("/" + id + "/withdraw", {});
          toast("課程已下架。");
          if (root.isConnected) await catalogView(root, esc, toast);
        } catch (e) {
          toast(e.message);
          button.disabled = false;
        }
      };
    }
  } catch {
    root.innerHTML =
      '<p role="alert">暫時無法同步公開課程，仍可觀看內建影片。</p><button id="refreshList">重試</button>';
  }
  root.querySelector("#refreshList").onclick = () =>
    catalogView(root, esc, toast);
}
export async function publishing(root, lessons, esc, toast) {
  root.innerHTML =
    "<small>匯入的影片預設私人。只有經授權的管理者能發布或下架。</small>";
  try {
    const status = await catalogRead();
    if (!root.isConnected) return;
    if (!status.publisher) {
      root.insertAdjacentHTML(
        "beforeend",
        status.configured
          ? '<a href="#line">先驗證 LINE 管理身分，再匯入私人教材 →</a>'
          : "<small>尚未設定公開課程服務。</small>",
      );
      return;
    }
    const pending = lessons.filter((l) => l.youtube && !l.courseId);
    root.innerHTML =
      "<h3>發布管理</h3><small>已通過管理者驗證。發布後所有人都能在網站和 LINE 使用教材與 Gemini，請先確認公開授權。</small>";
    if (!pending.length)
      root.insertAdjacentHTML(
        "beforeend",
        "<p>匯入 YouTube 後可在此選擇發布。</p>",
      );
    pending.forEach((l) => {
      const form = document.createElement("form");
      form.className = "publishForm";
      form.innerHTML = `<strong>${esc(l.title)}</strong><small>影片代碼　${esc(l.youtube)}</small>
      ${l.cues.length ? `<label><input type="checkbox" name="captions">一併公開 ${l.cues.length} 段授權字幕</label>` : ""}
      <label><input type="checkbox" name="rights" required>我有權公開這份教材，並同意用於雲端分析</label>
      <button class="primary">發布至公開課程</button><small role="status"></small>`;
      form.onsubmit = async (e) => {
        e.preventDefault();
        const button = form.querySelector("button"),
          shareCaptions = !!form.elements.captions?.checked;
        if (
          button.disabled ||
          !form.elements.rights.checked ||
          !confirm(
            "即將公開「" +
              l.title +
              "」的標題、影片連結" +
              (shareCaptions ? "與字幕" : "（不含自備字幕）") +
              "，確定發布？",
          )
        )
          return;
        button.disabled = true;
        try {
          const entry = await catalogRead("", {
            youtube: l.youtube,
            title: l.title,
            confirmPublic: true,
            shareCaptions,
            cues: shareCaptions ? l.cues : [],
          });
          toast("已發布至網站與 LINE，編號 " + entry.id);
          form.innerHTML = `<a href="#course/${entry.id}">查看已發布課程 · 編號 ${entry.id} →</a>`;
        } catch (error) {
          form.querySelector("small[role=status]").textContent = error.message;
          button.disabled = false;
        }
      };
      root.append(form);
    });
  } catch {
    root.insertAdjacentHTML(
      "beforeend",
      "<small>目前無法取得發布權限，仍可使用私人預覽。</small>",
    );
  }
}
