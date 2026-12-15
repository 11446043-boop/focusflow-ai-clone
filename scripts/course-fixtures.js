import { randomUUID } from "node:crypto";

// 僅由記憶體測試站載入，供展示修課與審核流程。
export async function fixtures(db) {
  await db.transaction(async (c) => {
    const teacher = (await c.query("SELECT id FROM ff_users WHERE code='t01'"))
      .rows[0].id;
    for (const [code, name, cover, category, time, location, count] of [
      [
        "IM301",
        "資料庫管理",
        "orbit",
        "資料科學",
        "週一 09:10",
        "資管館 301",
        4,
      ],
      [
        "IM408",
        "人工智慧與機器學習",
        "wave",
        "人工智慧",
        "週三 13:10",
        "電腦教室 B",
        2,
      ],
      [
        "IM205",
        "系統分析與設計",
        "summit",
        "資訊管理",
        "週四 10:10",
        "資管館 205",
        3,
      ],
      [
        "IM410",
        "數位行銷專題",
        "dusk",
        "電子商務",
        "週二 14:10",
        "商學館 102",
        0,
      ],
    ]) {
      const id = randomUUID();
      await c.query(
        "INSERT INTO ff_courses(id,name,code,cover,description,year,term,category,schedule,location,published) VALUES($1,$2,$3,$4,$5,115,$6,$7,$8,$9,$10)",
        [
          id,
          name,
          code,
          cover,
          "透過案例討論與分組實作，探索「" +
            name +
            "」的核心概念。此為隔離測試課程。",
          "上學期",
          category,
          time,
          location,
          count > 0,
        ],
      );
      await c.query("INSERT INTO ff_course_teachers VALUES($1,$2)", [
        id,
        teacher,
      ]);
      await c.query(
        "INSERT INTO ff_enrollments(course,student,status) SELECT $1,id,'active' FROM ff_users WHERE code LIKE 's%' ORDER BY code LIMIT $2",
        [id, count],
      );
      if (code === "IM301")
        await c.query(
          "INSERT INTO ff_enrollments(course,student,status) SELECT $1,id,'pending' FROM ff_users WHERE code='s05'",
          [id],
        );
      for (const [n, label] of ["課程導讀", "核心觀念", "案例實作"].entries())
        await c.query("INSERT INTO ff_chapters VALUES($1,$2,$3,$4)", [
          randomUUID(),
          id,
          label,
          n + 1,
        ]);
      await c.query(
        "INSERT INTO ff_announcements(id,course,title,body) VALUES($1,$2,$3,$4)",
        [
          randomUUID(),
          id,
          "歡迎加入課程",
          "請先閱讀課程介紹，確認上課時間與地點。",
        ],
      );
      await c.query(
        "INSERT INTO ff_course_log(course,actor,action) VALUES($1,$2,'建立隔離測試課程')",
        [id, teacher],
      );
    }
  });
}
