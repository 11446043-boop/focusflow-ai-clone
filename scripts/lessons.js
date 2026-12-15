import { fileURLToPath } from "node:url";
export const lessons = [
  [
    "主鍵與唯一性",
    "從學生資料表認識如何識別每一筆資料。",
    "主鍵用來唯一識別資料列。",
    "姓名可能重複，不能單靠姓名辨認學生。",
    "使用學號作為主鍵，值不能重複或留空。",
  ],
  [
    "外鍵與參照完整性",
    "從修課關係理解兩張表的連結。",
    "修課表需要連結到學生資料表。",
    "外鍵會參照另一張表的主鍵或唯一鍵。",
    "外鍵限制能避免新增不存在的學生修課紀錄。",
  ],
];
export async function addLessons(db, app) {
  app.locals.samples = new Map();
  for (const [index, [title, description, ...lines]] of lessons.entries()) {
    const id = "labvideo00" + index;
    await db.put({
      [id]: {
        id,
        title,
        description,
        segments: lines.map((text, i) => ({
          start: i * 8,
          end: (i + 1) * 8,
          text,
        })),
      },
    });
    await db.query(
      "INSERT INTO ff_course_videos SELECT course,$1,h.id FROM ff_chapters h JOIN ff_courses c ON c.id=h.course WHERE c.code='IM301' AND position=$2",
      [id, index + 1],
    );
    app.locals.samples.set(
      id,
      fileURLToPath(new URL("./media/" + index + ".webm", import.meta.url)),
    );
  }
}
export async function exemplars(db) {
  const { readFile } = await import("node:fs/promises");
  const bytes = await readFile(new URL("./media/recap.mp4", import.meta.url));
  const course = (
    await db.query("SELECT id FROM ff_courses WHERE code='IM301'")
  ).rows[0].id;
  const teacher = (await db.query("SELECT id FROM ff_users WHERE code='t01'"))
    .rows[0].id;
  await db.query(
    "INSERT INTO ff_shorts(id,course,author,title,theme,bytes,mime,status) VALUES($1,$2,$3,'展示範例｜主鍵與外鍵','wave',$4,'video/mp4','live')",
    [crypto.randomUUID(), course, teacher, bytes],
  );
  await db.query(
    "INSERT INTO ff_scripts(course,author,title,duration,body) VALUES($1,$2,'合成教材｜關聯資料庫',30,'第一鏡：展示學生表，說明主鍵。第二鏡：以選課表說明外鍵。第三鏡：核對兩表的學號。')",
    [course, teacher],
  );
  for (const q of ["什麼是主鍵", "主鍵是什麼", "學號可以重複嗎"])
    await db.query(
      "INSERT INTO ff_questions(course,question,topic) VALUES($1,$2,'合成範例｜資料表')",
      [course, q],
    );
}
