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
