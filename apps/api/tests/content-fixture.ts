import { createTestD1 } from "./d1";

/** 每种父资源包含 205 条记录，另一个父资源包含 5 条，第三个为空。 */
export const createContentFixture = () => {
  const fixture = createTestD1();
  const { sqlite } = fixture;

  sqlite.run(`CREATE TABLE IF NOT EXISTS class_info (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, credits INTEGER, hours INTEGER,
    category TEXT NOT NULL, method TEXT NOT NULL, course_no TEXT, teacher_name TEXT,
    likes INTEGER DEFAULT 0, dislikes INTEGER DEFAULT 0
  )`);
  sqlite.run(`CREATE TABLE IF NOT EXISTS class_reviews (
    id INTEGER PRIMARY KEY, class_id INTEGER NOT NULL, reviewed_at TEXT NOT NULL,
    attitude INTEGER NOT NULL, comment TEXT
  )`);
  sqlite.run(`CREATE TABLE IF NOT EXISTS food_spots (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL,
    description TEXT, address TEXT, latitude REAL NOT NULL, longitude REAL NOT NULL,
    link_url TEXT, dishes TEXT, nickname TEXT NOT NULL, created_at TEXT NOT NULL
  )`);
  sqlite.run(`CREATE TABLE IF NOT EXISTS food_reviews (
    id INTEGER PRIMARY KEY, spot_id INTEGER NOT NULL, nickname TEXT NOT NULL,
    rating INTEGER NOT NULL, taste INTEGER, portion INTEGER, environment INTEGER,
    body TEXT, link_url TEXT, dishes TEXT, created_at TEXT NOT NULL
  )`);
  sqlite.run(`CREATE TABLE IF NOT EXISTS wall_posts (
    id INTEGER PRIMARY KEY, parent_id INTEGER, nickname TEXT NOT NULL,
    body TEXT NOT NULL, tag TEXT NOT NULL DEFAULT '其他',
    like_count INTEGER NOT NULL DEFAULT 0, comment_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`);

  for (const id of [1, 2, 3]) {
    sqlite.run(
      "INSERT INTO class_info (id, name, category, method) VALUES (?, ?, '选修', '考试')",
      [id, `课程${id}`]
    );
    sqlite.run(
      "INSERT INTO food_spots (id, name, category, latitude, longitude, nickname, created_at) VALUES (?, ?, '食堂窗口', 35, 113, '同学', '2026-01-01')",
      [id, `地点${id}`]
    );
    sqlite.run(
      "INSERT INTO wall_posts (id, nickname, body, created_at) VALUES (?, '同学', '帖子', '2026-01-01')",
      [id]
    );
  }

  const sequence = `WITH RECURSIVE entries(n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM entries WHERE n < 205
  )`;

  sqlite.run(`${sequence} INSERT INTO class_reviews (id, class_id, attitude, comment, reviewed_at)
    SELECT 1000 + n, 1, 1, '评价', '2026-01-01' FROM entries`);
  sqlite.run(`${sequence} INSERT INTO food_reviews (id, spot_id, nickname, rating, body, dishes, created_at)
    SELECT 1000 + n, 1, '同学', 4, '评价', '["米饭"]', '2026-01-01' FROM entries`);
  sqlite.run(`${sequence} INSERT INTO wall_posts (id, parent_id, nickname, body, created_at)
    SELECT 1000 + n, 1, '同学', '评论', '2026-01-01' FROM entries`);

  for (const id of [2001, 2002, 2003, 2004, 2005]) {
    sqlite.run(
      "INSERT INTO class_reviews (id, class_id, attitude, comment, reviewed_at) VALUES (?, 2, 0, '其他课程', '2026-01-01')",
      [id]
    );
    sqlite.run(
      "INSERT INTO food_reviews (id, spot_id, nickname, rating, created_at) VALUES (?, 2, '同学', 2, '2026-01-01')",
      [id]
    );
    sqlite.run(
      "INSERT INTO wall_posts (id, parent_id, nickname, body, created_at) VALUES (?, 2, '同学', '其他帖子', '2026-01-01')",
      [id]
    );
  }

  return fixture;
};
