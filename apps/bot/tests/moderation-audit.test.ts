import { Database as Sqlite } from "bun:sqlite";
import * as checks from "bun:test";

import { moderationAudits } from "@hackhtu/db";
import type { Database } from "@hackhtu/db";
import { drizzle } from "drizzle-orm/bun-sqlite";
import type { Bot } from "grammy";
import type { CallbackQuery } from "grammy/types";
import { z } from "zod";

import {
  labelModerationAudit,
  nextPendingModerationAudit,
  saveModerationAudit,
  shouldSampleAllowedAudit,
} from "../src/features/moderation-audit";
import { handleModerationReviewCallback } from "../src/handlers/moderation-review";

const connections: Sqlite[] = [];

checks.afterEach(() => {
  for (const connection of connections.splice(0)) {
    connection.close();
  }
});

const setup = () => {
  const sqlite = new Sqlite(":memory:");
  connections.push(sqlite);
  sqlite.run(`CREATE TABLE moderation_audits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat_id INTEGER NOT NULL,
    message_id INTEGER NOT NULL,
    user_id INTEGER,
    candidate TEXT NOT NULL,
    context TEXT NOT NULL,
    decision TEXT NOT NULL,
    source TEXT NOT NULL,
    model TEXT,
    probability REAL,
    signals TEXT,
    prompt_version TEXT NOT NULL,
    label TEXT,
    reviewed_by INTEGER,
    reviewed_at INTEGER,
    created_at INTEGER NOT NULL
  )`);
  sqlite.run(
    "CREATE UNIQUE INDEX idx_moderation_audits_message ON moderation_audits (chat_id, message_id)"
  );

  // SAFETY: 被测审核查询只依赖 SQLite-compatible Drizzle 查询接口；不会触达 D1。
  const db = drizzle(sqlite) as Database;

  return { db, sqlite };
};

const audit = {
  chatId: -100_123,
  messageId: 42,
  userId: 7,
  candidate: "[时间] 测试用户(7,#42): 需要审核的内容",
  context: Array.from(
    { length: 7 },
    (_, index) => `[时间] 用户${index}(123,#${index}): 上下文 ${index}`
  ),
  decision: "violation" as const,
  source: "model" as const,
  model: "@cf/cloudflare/clef-flash",
  probability: 0.83,
  signals: {
    fraudOrImpersonation: 0.83,
    gamblingPromotion: 0.02,
    illegalTrade: 0.01,
    religiousRecruitment: 0.03,
    repeatedSpam: 0.04,
  },
  promptVersion: "dimensions-v1",
};

checks.test("放行抽样稳定且接近 5%", () => {
  let sampled = 0;

  for (let messageId = 1; messageId <= 2000; messageId += 1) {
    const selected = shouldSampleAllowedAudit(-100_123, messageId);
    checks.expect(selected).toBe(shouldSampleAllowedAudit(-100_123, messageId));

    if (selected) {
      sampled += 1;
    }
  }

  checks.expect(sampled).toBeGreaterThan(65);
  checks.expect(sampled).toBeLessThan(135);
});

checks.test("保存时限长、匿名化、去重并只保留最近五条上下文", async () => {
  const { db } = setup();
  await saveModerationAudit(db, audit, 1_000_000);
  await saveModerationAudit(db, audit, 1_000_001);

  const row = await nextPendingModerationAudit(db, audit.chatId, 1_000_002);
  checks.expect(row?.candidate).toContain("(用户,#消息)");
  checks.expect(row?.context).not.toContain("(123,#");
  checks.expect(JSON.parse(row?.context ?? "[]")).toHaveLength(5);
  checks.expect(row?.probability).toBe(0.83);

  const savedSignals = z
    .object({ fraudOrImpersonation: z.number() })
    .parse(JSON.parse(row?.signals ?? "{}"));

  checks.expect(savedSignals.fraudOrImpersonation).toBe(0.83);
});

checks.test("只存 5% 放行样本，并在写入时清理 90 天前数据", async () => {
  const { db, sqlite } = setup();
  sqlite.run(`INSERT INTO moderation_audits (
    chat_id, message_id, candidate, context, decision, source,
    prompt_version, created_at
  ) VALUES (-100123, 1, '旧记录', '[]', 'violation', 'model', 'old', 1)`);

  const sampledId = Array.from({ length: 200 }, (_, index) => index + 2).find(
    (messageId) => shouldSampleAllowedAudit(audit.chatId, messageId)
  );

  const unsampledId = Array.from({ length: 200 }, (_, index) => index + 2).find(
    (messageId) => !shouldSampleAllowedAudit(audit.chatId, messageId)
  );

  checks.expect(sampledId).toBeDefined();
  checks.expect(unsampledId).toBeDefined();

  const now = 90 * 24 * 60 * 60 * 1000 + 2;
  const allowed = { ...audit, decision: "allowed" as const };
  checks
    .expect(
      await saveModerationAudit(
        db,
        { ...allowed, messageId: sampledId ?? 2 },
        now
      )
    )
    .toBe(true);
  checks
    .expect(
      await saveModerationAudit(
        db,
        { ...allowed, messageId: unsampledId ?? 3 },
        now
      )
    )
    .toBe(false);

  const rows = await db.select().from(moderationAudits);
  checks.expect(rows).toHaveLength(1);
  checks.expect(rows[0]?.decision).toBe("allowed");
});

checks.test("管理员标签记录审核人，且不能重复覆盖", async () => {
  const { db } = setup();
  await saveModerationAudit(db, audit, 1_000_000);

  checks
    .expect(
      await labelModerationAudit(db, 1, audit.chatId, "allowed", 88, 1_000_100)
    )
    .toBe(true);
  checks
    .expect(
      await labelModerationAudit(
        db,
        1,
        audit.chatId,
        "violation",
        99,
        1_000_200
      )
    )
    .toBe(false);

  const row = await nextPendingModerationAudit(db, audit.chatId, 1_000_300);
  checks.expect(row).toBeNull();

  const saved = await db.select().from(moderationAudits);

  checks.expect(saved[0]?.label).toBe("allowed");
  checks.expect(saved[0]?.reviewedBy).toBe(88);
});

checks.test("审核按钮拒绝非管理员", async () => {
  const { db } = setup();
  await saveModerationAudit(db, audit, 1_000_000);
  const answers: string[] = [];

  // SAFETY: 回调测试只调用下方两个 stub API 和 botInfo，不发起 Telegram 网络请求。
  const bot = {
    botInfo: { id: 8_812_341 },
    api: {
      getChatAdministrators: async () => [
        { user: { id: 900, is_bot: false, first_name: "admin" } },
      ],
      answerCallbackQuery: async (_id: string, options: { text: string }) => {
        answers.push(options.text);
      },
    },
  } as Bot;

  // SAFETY: 仅提供 callback handler 读取的字段；本测试不访问其他 Update 属性。
  const query = {
    id: "callback-audit-test",
    data: "audit:1:allowed",
    from: { id: 901 },
    message: {
      message_id: 50,
      chat: { id: audit.chatId, type: "supergroup" },
    },
  } as CallbackQuery;

  checks
    .expect(await handleModerationReviewCallback(bot, db, query))
    .toBe(true);
  checks.expect(answers[0]).toContain("只有群管理员");
  const row = await nextPendingModerationAudit(db, audit.chatId, 1_000_001);
  checks.expect(row?.label).toBeNull();
});
