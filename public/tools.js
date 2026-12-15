const encodeFile = (file) =>
  new Promise((resolve, reject) => {
    if (!file || file.size > 16777216)
      return reject(Error("請選擇 16 MB 內的檔案"));
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(",")[1]);
    reader.onerror = () => reject(Error("無法讀取"));
    reader.readAsDataURL(file);
  });
document.querySelector("#subtitle").onchange = async (e) => {
  const f = e.target.files[0];
  if (f && f.size <= 750000) $("#manual").value = await f.text();
  else toast("請選擇小於 750 KB 的字幕");
};
function tool(panel, title, html) {
  panel.insertAdjacentHTML(
    "beforeend",
    `<details class="box extra"><summary>${title}</summary><div>${html}</div></details>`,
  );
  return panel.lastElementChild.lastElementChild;
}
function bind(box, action) {
  box.onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    b.disabled = true;
    try {
      await action(b);
    } catch (err) {
      toast(err.message);
    } finally {
      b.disabled = false;
    }
  };
}
function extensions(panel, data, can) {
  const id = data.course.id;
  if (!data.course.archived) shortPanel(panel, id, can, data.videos);
  if (can) analytics(panel, id);
  if (can) screenplay(panel, id);
  if (can) {
    if (data.videos.length) {
      const edit = tool(
        panel,
        "更新教材字幕",
        `<label>影片<select>${data.videos.map((v) => '<option value="' + esc(v.id) + '">' + esc(v.title) + "</option>").join("")}</select></label><label>選取 SRT 或 VTT<input type="file" accept=".srt,.vtt"></label><button class="solid">更新字幕與索引</button><button class="soft">下載目前 SRT</button>`,
      );
      bind(edit, async (b) => {
        if (b.className === "soft") {
          const video = await api(
            "/videos/" + edit.querySelector("select").value,
          );
          const stamp = (t) =>
            new Date(t * 1000).toISOString().slice(11, 23).replace(".", ",");
          const a = document.createElement("a");
          a.href = URL.createObjectURL(
            new Blob(
              [
                video.segments
                  .map((s, i) =>
                    [
                      i + 1,
                      stamp(s.start) + " --> " + stamp(s.end),
                      s.text,
                    ].join("\n"),
                  )
                  .join("\n\n"),
              ],
              { type: "text/plain" },
            ),
          );
          a.download = video.id + ".srt";
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 3000);
          return;
        }
        const file = edit.querySelector("input").files[0];
        if (!file || file.size > 750000) throw Error("請選擇字幕");
        if (
          !(await ux.confirmChange("更新此影片的字幕？舊版會存入歷史資料表。"))
        )
          return;
        await post(
          "/subtitles/" + id + "/" + edit.querySelector("select").value,
          { caption: await file.text() },
        );
        toast("已更新字幕與索引");
      });
    }
    const box = tool(
      panel,
      "上傳教學影片",
      `<label>影片名稱<input maxlength="149"></label><label>MP4 或 WebM，最多 512 MiB<input type="file" accept="video/mp4,video/webm"></label><label>SRT 或 VTT 字幕<input type="file" accept=".srt,.vtt"></label><button class="solid">上傳並建立索引</button><p role="status"></p><progress value="0" max="1"></progress>`,
    );
    bind(box, async () => {
      const [title, file, caps] = box.querySelectorAll("input");
      if (!caps.files.length || caps.files[0].size > 750000)
        throw Error("請提供字幕");
      const movie = file.files[0],
        caption = await caps.files[0].text();
      if (!movie) throw Error("請選擇影片");
      const root = "/media/" + id + "/uploads";
      const upload = await post(root, { title: title.value, size: movie.size });
      const target = root + "/" + upload.id,
        n = Math.ceil(movie.size / upload.unit);
      for (let i = 0; i < n; i++) {
        box.querySelector("p").textContent = "上傳中 · " + (i + 1) + " / " + n;
        const part = {
          part: i,
          file: await encodeFile(
            movie.slice(i * upload.unit, (i + 1) * upload.unit),
          ),
        };
        try {
          await post(target, part);
        } catch {
          await new Promise((r) => setTimeout(r, 1000));
          await post(target, part);
        }
        box.querySelector("progress").value = (i + 1) / n;
      }
      box.querySelector("p").textContent = "驗證影片並建立字幕索引中…";
      await post(target, { caption });
      if (campus.id === id) await campus.open(id);
      toast("已新增影片，可至教材與助教設定章節");
    });
  }
}
async function enterPlatform() {
  await show("home");
  const match = location.hash.match(
    /^#lesson=([a-f0-9-]{36})\/([\w-]{11})\/(\d+(?:\.\d+)?)$/,
  );
  if (!match) return;
  history.replaceState(null, "", "/");
  await campus.open(match[1], "media");
  $("#vsel").value = match[2];
  if ($("#vsel").value) await studio.pick(Number(match[3]));
}
function analytics(panel, id) {
  const box = tool(
    panel,
    "學習難點與熱門提問",
    '<p>近 30 天最新 500 筆學生同意分享的提問，依命中教材與相似字詞分群。次數僅供參考。</p><button class="solid">查看排行</button><button>AI 教學建議</button><button>匯出 CSV</button><div></div>',
  );
  bind(box, async (b) => {
    const advice = b === box.children[2];
    const r = await post("/insights/" + id, { advice });
    box.lastChild.innerHTML =
      r.list
        .map(
          (g) =>
            "<p>" +
            esc(g.topic) +
            " · " +
            esc(g.question) +
            "　" +
            g.count +
            ' 次</p><progress max="' +
            r.list[0].count +
            '" value="' +
            g.count +
            '"></progress>',
        )
        .join("") || "尚無已分享的問題";
    box.lastChild.insertAdjacentHTML(
      "afterbegin",
      "<p>具備語意向量的提問共 " + r.semantic + " 筆，其他使用字詞比對。</p>",
    );
    if (advice && r.list.length)
      box.lastChild.insertAdjacentHTML(
        "afterbegin",
        '<p class="prose">' + esc(r.advice || "尚未取得 Gemini 建議") + "</p>",
      );
    if (b === box.children[3]) {
      const a = document.createElement("a");
      const csv = [
        ["教材", "問題", "次數"],
        ...r.list.map((g) => [g.topic, g.question, g.count]),
      ]
        .map((row) =>
          row
            .map(
              (x) =>
                '"' +
                (/^[\s]*[=+@-]/.test(x) ? "'" : "") +
                String(x).replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n");
      a.href = URL.createObjectURL(
        new Blob(["\ufeff" + csv], { type: "text/csv" }),
      );
      a.download = "提問統計.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
  });
}
function screenplay(panel, id) {
  const box = tool(
    panel,
    "短影音腳本工作室",
    '<label>主題<input maxlength="80"></label><label>目標長度<select><option value="30">30 秒</option><option value="60">60 秒</option><option value="90">90 秒</option></select></label><button class="solid">Gemini 產生分鏡</button><label>分鏡、旁白與字幕<textarea rows="8" maxlength="12000"></textarea></label><button class="solid">儲存新版本</button><button>載入歷史版本</button><div></div>',
  );
  const [title, duration, body] = box.querySelectorAll("input,select,textarea");
  let versions = [];
  bind(box, async (b) => {
    if (b.dataset.version) {
      const v = versions[b.dataset.version];
      title.value = v.title;
      duration.value = v.duration;
      body.value = v.body;
      return;
    }
    const op =
      b === box.children[2]
        ? "generate"
        : b === box.children[4]
          ? "save"
          : "list";
    const r = await post("/scripts/" + id, {
      op,
      title: title.value,
      duration: +duration.value,
      body: body.value,
    });
    if (op === "generate") body.value = r.draft;
    if (op === "save") toast("已儲存版本 " + r.id);
    if (op === "list") {
      versions = r;
      box.lastChild.innerHTML =
        r
          .map(
            (v, i) =>
              '<button data-version="' +
              i +
              '">#' +
              v.id +
              " " +
              esc(v.title) +
              " · " +
              when(v.created) +
              "</button>",
          )
          .join("") || "尚無版本";
    }
  });
}
