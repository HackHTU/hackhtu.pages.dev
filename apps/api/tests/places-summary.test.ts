import * as checks from "bun:test";

import { z } from "zod";

import { app } from "../src/app";
import { createContentFixture } from "./content-fixture";

const connections: ReturnType<typeof createContentFixture>["sqlite"][] = [];

const resultSchema = z.object({
  items: z.array(
    z.object({
      id: z.number(),
      reviewCount: z.number(),
      averageRating: z.number().nullable(),
    })
  ),
  total: z.number(),
});

checks.afterEach(() => {
  for (const connection of connections.splice(0)) {
    connection.close();
  }
});

checks.test("地点分页只聚合本页地点，保留无评价地点和正确统计", async () => {
  const { db, sqlite, queries } = createContentFixture();
  connections.push(sqlite);

  const response = await app.request(
    "/api/places/spots?page=3&pageSize=1",
    undefined,
    { DB: db }
  );

  checks.expect(response.status).toBe(200);
  checks.expect(resultSchema.parse(await response.json())).toEqual({
    items: [{ id: 1, reviewCount: 205, averageRating: 4 }],
    total: 3,
  });

  const aggregations = queries.filter((query) =>
    query.includes('from "food_reviews"')
  );

  checks.expect(aggregations).toHaveLength(1);
  checks
    .expect(aggregations[0])
    .toContain('where "food_reviews"."spot_id" in (?)');

  const unrated = await app.request(
    "/api/places/spots?page=1&pageSize=1",
    undefined,
    { DB: db }
  );

  checks
    .expect(resultSchema.parse(await unrated.json()).items)
    .toEqual([{ id: 3, reviewCount: 0, averageRating: null }]);
});

checks.test(
  "地点列表空页及搜索无结果不执行评价聚合，旧 food 别名同样受限",
  async () => {
    const { db, sqlite, queries } = createContentFixture();
    connections.push(sqlite);

    const before = queries.length;

    const responses = await Promise.all(
      [
        "/api/places/spots?page=100&pageSize=1",
        "/api/places/spots?q=不存在的地点",
        "/api/food/spots?q=不存在的地点",
      ].map(async (path) => await app.request(path, undefined, { DB: db }))
    );

    for (const response of responses) {
      checks.expect(response.status).toBe(200);
    }

    const results = await Promise.all(
      responses.map(async (response) => await response.json())
    );

    for (const result of results) {
      checks.expect(resultSchema.parse(result).items).toEqual([]);
    }

    checks
      .expect(
        queries
          .slice(before)
          .some((query) => query.includes('from "food_reviews"'))
      )
      .toBe(false);
  }
);

checks.test(
  "地图单页 300 个地点聚合不超过 D1 每条查询 100 个绑定参数",
  async () => {
    const { db, sqlite, queries } = createContentFixture();
    connections.push(sqlite);
    sqlite.run(`WITH RECURSIVE entries(n) AS (
    SELECT 4 UNION ALL SELECT n + 1 FROM entries WHERE n < 300
  ) INSERT INTO food_spots (id, name, category, latitude, longitude, nickname, created_at)
    SELECT n, '地点' || n, '其他', 35, 113, '同学', '2026-01-01' FROM entries`);

    const response = await app.request(
      "/api/places/spots?pageSize=300",
      undefined,
      { DB: db }
    );

    checks.expect(response.status).toBe(200);
    const result = resultSchema.parse(await response.json());
    checks.expect(result.items).toHaveLength(300);
    checks
      .expect(result.items.find((item) => item.id === 1))
      .toEqual({ id: 1, reviewCount: 205, averageRating: 4 });

    const aggregations = queries.filter((query) =>
      query.includes('from "food_reviews"')
    );

    checks.expect(aggregations).toHaveLength(3);

    for (const query of aggregations) {
      checks.expect(query.match(/\?/gu)).toHaveLength(100);
    }
  }
);
