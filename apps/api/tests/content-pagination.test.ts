import * as checks from "bun:test";

import { z } from "zod";

import { app } from "../src/app";
import { createContentFixture } from "./content-fixture";

const connections: ReturnType<typeof createContentFixture>["sqlite"][] = [];
const rowsSchema = z.array(z.object({ id: z.number() }));

checks.afterEach(() => {
  for (const connection of connections.splice(0)) {
    connection.close();
  }
});

const setup = () => {
  const fixture = createContentFixture();
  connections.push(fixture.sqlite);

  return fixture;
};

const resources = [
  {
    path: "/api/wall/posts/1/comments",
    insert:
      "INSERT INTO wall_posts (id, parent_id, nickname, body, created_at) VALUES (3001, 1, '同学', '最新', '2026-01-02')",
  },
  {
    path: "/api/classes/1/reviews",
    insert:
      "INSERT INTO class_reviews (id, class_id, attitude, comment, reviewed_at) VALUES (3001, 1, 2, '最新', '2026-01-02')",
  },
  {
    path: "/api/places/spots/1/reviews",
    insert:
      "INSERT INTO food_reviews (id, spot_id, nickname, rating, body, created_at) VALUES (3001, 1, '同学', 5, '最新', '2026-01-02')",
  },
] as const;

for (const resource of resources) {
  checks.test(
    `${resource.path}: 超过 200 条仍可全部读取，跨页无重复`,
    async () => {
      const { db } = setup();
      const ids: number[] = [];
      let cursor: string | null = null;

      for (let page = 0; page < 6; page += 1) {
        const query = new URLSearchParams({ limit: "37" });

        if (cursor !== null) {
          query.set("cursor", cursor);
        }

        // oxlint-disable-next-line no-await-in-loop -- 下一页请求依赖上一页返回的游标。
        const response = await app.request(
          `${resource.path}?${query}`,
          undefined,
          { DB: db }
        );

        checks.expect(response.status).toBe(200);
        // oxlint-disable-next-line no-await-in-loop -- 解析当前页后才能校验并取得下一页游标。
        const rows = rowsSchema.parse(await response.json());
        checks.expect(rows.length).toBeLessThanOrEqual(37);
        ids.push(...rows.map((row) => row.id));
        cursor = response.headers.get("X-Next-Cursor");

        if (page < 5) {
          checks.expect(cursor).toBe(String(rows.at(-1)?.id));
        }
      }

      checks.expect(cursor).toBeNull();
      checks
        .expect(ids)
        .toEqual(Array.from({ length: 205 }, (_, index) => 1205 - index));
      checks.expect(new Set(ids).size).toBe(205);
    }
  );

  checks.test(
    `${resource.path}: 默认和最大页长有界，恰好一整页时没有下一页`,
    async () => {
      const { db } = setup();
      const first = await app.request(resource.path, undefined, { DB: db });
      checks.expect(rowsSchema.parse(await first.json())).toHaveLength(50);

      const maximum = await app.request(
        `${resource.path}?limit=200`,
        undefined,
        { DB: db }
      );

      checks.expect(rowsSchema.parse(await maximum.json())).toHaveLength(200);
      checks.expect(maximum.headers.get("X-Next-Cursor")).toBe("1006");

      const final = await app.request(
        `${resource.path}?limit=41&cursor=1042`,
        undefined,
        { DB: db }
      );

      checks.expect(rowsSchema.parse(await final.json())).toHaveLength(41);
      checks.expect(final.headers.get("X-Next-Cursor")).toBeNull();
    }
  );

  checks.test(
    `${resource.path}: 拒绝非法页长及游标，验证失败不查询数据库`,
    async () => {
      const { db, queries } = setup();

      const before = queries.length;

      const responses = await Promise.all(
        [
          "limit=0",
          "limit=-1",
          "limit=201",
          "limit=1.5",
          "limit=NaN",
          "cursor=0",
          "cursor=-1",
          "cursor=1.5",
          "cursor=NaN",
          "cursor=",
          "cursor=9007199254740992",
        ].map(
          async (query) =>
            await app.request(`${resource.path}?${query}`, undefined, {
              DB: db,
            })
        )
      );

      for (const response of responses) {
        checks.expect(response.status).toBe(400);
      }

      checks.expect(queries.length).toBe(before);
    }
  );

  checks.test(
    `${resource.path}: 父资源隔离，空资源与不存在资源状态明确`,
    async () => {
      const { db } = setup();

      const other = await app.request(
        resource.path.replace("/1/", "/2/"),
        undefined,
        { DB: db }
      );

      checks
        .expect(rowsSchema.parse(await other.json()).map((row) => row.id))
        .toEqual([2005, 2004, 2003, 2002, 2001]);

      const empty = await app.request(
        resource.path.replace("/1/", "/3/"),
        undefined,
        { DB: db }
      );

      checks.expect(empty.status).toBe(200);
      checks.expect(await empty.json()).toEqual([]);
      checks.expect(empty.headers.get("X-Next-Cursor")).toBeNull();

      const beyond = await app.request(`${resource.path}?cursor=1`, undefined, {
        DB: db,
      });

      checks.expect(await beyond.json()).toEqual([]);
      checks.expect(beyond.headers.get("X-Next-Cursor")).toBeNull();

      const missing = await app.request(
        resource.path.replace("/1/", "/9999/"),
        undefined,
        { DB: db }
      );

      checks.expect(missing.status).toBe(404);
    }
  );

  checks.test(
    `${resource.path}: 翻页期间新增不重复旧记录，重取第一页立即看到新增`,
    async () => {
      const { db, sqlite } = setup();

      const first = await app.request(`${resource.path}?limit=100`, undefined, {
        DB: db,
      });

      const firstIds = rowsSchema
        .parse(await first.json())
        .map((row) => row.id);

      sqlite.run(resource.insert);

      const second = await app.request(
        `${resource.path}?limit=100&cursor=${first.headers.get("X-Next-Cursor")}`,
        undefined,
        { DB: db }
      );

      const secondIds = rowsSchema
        .parse(await second.json())
        .map((row) => row.id);

      checks
        .expect(secondIds)
        .toEqual(Array.from({ length: 100 }, (_, index) => 1105 - index));
      checks.expect(new Set([...firstIds, ...secondIds]).size).toBe(200);

      const refreshed = await app.request(resource.path, undefined, { DB: db });
      checks.expect(rowsSchema.parse(await refreshed.json())[0]?.id).toBe(3001);
    }
  );
}

checks.test("墙评论不能作为帖子的父资源", async () => {
  const { db } = setup();

  const response = await app.request(
    "/api/wall/posts/1001/comments?limit=1",
    undefined,
    { DB: db }
  );

  checks.expect(response.status).toBe(404);
});
