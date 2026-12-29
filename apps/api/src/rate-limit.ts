import { botMeta, createDb } from "@hackhtu/db";
import { sql } from "drizzle-orm";
import type { Context } from "hono";

import type { Bindings } from "./env";

/** 固定窗口原子计数，所有并发请求共享 D1 中的配额。 */
export const hitWriteLimit = async (
  c: Context<{ Bindings: Bindings }>,
  scope: string,
  maxWrites = 10
): Promise<boolean> => {
  const ip = c.req.header("CF-Connecting-IP");

  if (ip === undefined || ip.length === 0) {
    return false;
  }

  const now = Date.now();
  const expiredBefore = now - 10 * 60 * 1000;

  const [row] = await createDb(c.env.DB)
    .insert(botMeta)
    .values({ key: `rl:v2:${scope}:${ip}`, value: "1", updatedAt: now })
    .onConflictDoUpdate({
      target: botMeta.key,
      set: {
        value: sql`CASE WHEN ${botMeta.updatedAt} <= ${expiredBefore} THEN '1' ELSE CAST(MIN(CAST(${botMeta.value} AS INTEGER) + 1, ${maxWrites + 1}) AS TEXT) END`,
        updatedAt: sql`CASE WHEN ${botMeta.updatedAt} <= ${expiredBefore} THEN ${now} ELSE ${botMeta.updatedAt} END`,
      },
    })
    .returning({ value: botMeta.value });

  return Number(row.value) > maxWrites;
};
