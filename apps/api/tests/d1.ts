import { Database } from "bun:sqlite";
import type { SQLQueryBindings } from "bun:sqlite";

/** 运行真实 SQLite 查询，模拟测试所用的 D1 prepare/batch 接口。 */
export const createTestD1 = () => {
  const sqlite = new Database(":memory:");
  const queries: string[] = [];

  const prepare = (query: string, values: SQLQueryBindings[] = []) => ({
    bind: (...bound: SQLQueryBindings[]) => prepare(query, bound),
    // oxlint-disable-next-line require-await -- D1 的异步接口由同步本地 SQLite 实现。
    raw: async () => {
      queries.push(query);

      return sqlite.query(query).values(...values);
    },
    // oxlint-disable-next-line require-await -- D1 的异步接口由同步本地 SQLite 实现。
    all: async () => {
      queries.push(query);

      return {
        results: sqlite.query(query).all(...values),
        success: true,
      };
    },
    // oxlint-disable-next-line require-await -- D1 的异步接口由同步本地 SQLite 实现。
    run: async () => {
      queries.push(query);
      const result = sqlite.query(query).run(...values);

      return {
        results: [],
        success: true,
        meta: { changes: result.changes },
      };
    },
  });

  const client = {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => {
      const results = [];
      sqlite.run("BEGIN");

      try {
        for (const statement of statements) {
          // oxlint-disable-next-line no-await-in-loop -- 模拟同一事务内顺序执行的 D1 batch。
          results.push(await statement.all());
        }

        sqlite.run("COMMIT");

        return results;
      } catch (error) {
        sqlite.run("ROLLBACK");
        throw error;
      }
    },
  };

  // SAFETY: 测试只走上述实现的 prepare/bind/raw/all/run/batch 路径。
  // oxlint-disable-next-line anti-slop/no-chained-type-assertions, no-unsafe-type-assertion -- 有意只实现测试路径使用的 D1 接口。
  const db = client as unknown as D1Database;

  return { db, sqlite, queries };
};
