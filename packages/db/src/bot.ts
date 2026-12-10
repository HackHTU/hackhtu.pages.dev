import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * Telegram bot 的数据表。
 *
 * 这些表与站点表共用同一个 HackHTUDB 实例，但命名和用途保持独立，
 * 避免 bot 的运行时数据影响课程/评论查询。
 *
 * 去重键是 `(feed_id, post_guid)`：两个 feed 里出现相同的 guid 时不会互相顶掉。
 */
export const rssHistory = sqliteTable(
  "rss_history",
  {
    postGuid: text("post_guid").notNull(),
    feedId: text("feed_id").notNull(),
    timestamp: integer("timestamp").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.feedId, table.postGuid] }),
    index("idx_rss_history_feed").on(table.feedId),
  ]
);

export const aiContext = sqliteTable(
  "ai_context",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    chatId: integer("chat_id").notNull(),
    role: text("role").notNull(),
    content: text("content").notNull(),
    tokens: integer("tokens").notNull().default(0),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_ai_context_chat").on(table.chatId, table.id)]
);

export const aiSummary = sqliteTable("ai_summary", {
  chatId: integer("chat_id").primaryKey(),
  summary: text("summary").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

/**
 * 每个群一份长期记忆文档（Markdown 文本）。正文会注入系统提示，
 * 由 ai 的 remember / forget 工具读写，超长时丢弃最旧的行。
 */
export const aiMemory = sqliteTable("ai_memory", {
  chatId: integer("chat_id").primaryKey(),
  content: text("content").notNull().default(""),
  updatedAt: integer("updated_at").notNull(),
});

export const verifications = sqliteTable(
  "verifications",
  {
    token: text("token").primaryKey(),
    chatId: integer("chat_id").notNull(),
    userId: integer("user_id").notNull(),
    questionId: text("question_id").notNull(),
    answerIndex: integer("answer_index").notNull(),
    status: text("status").notNull().default("pending"),
    createdAt: integer("created_at").notNull(),
    expiresAt: integer("expires_at").notNull(),
    resolvedAt: integer("resolved_at"),
  },
  (table) => [
    index("idx_verifications_user").on(table.chatId, table.userId),
    index("idx_verifications_expiry").on(table.expiresAt),
  ]
);

/**
 * 违规警告计数（三次警告制）：每个群每个用户一行。
 *
 * 命中违规内容时 strikes 加一：1、2 次只删除消息并警告，累计到 3 次封禁。
 * 管理员按「解除警告 / 解除封禁」按钮时把 strikes 清零重新计数。
 */
export const moderationStrikes = sqliteTable(
  "moderation_strikes",
  {
    chatId: integer("chat_id").notNull(),
    userId: integer("user_id").notNull(),
    strikes: integer("strikes").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.chatId, table.userId] })]
);

/**
 * 违规审核样本：保存模型拦截事件，以及少量模型放行样本，供管理员标注。
 * 正文和上下文由写入端限长，原始媒体不入库。
 */
export const moderationAudits = sqliteTable(
  "moderation_audits",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    chatId: integer("chat_id").notNull(),
    messageId: integer("message_id").notNull(),
    userId: integer("user_id"),
    candidate: text("candidate").notNull(),
    context: text("context").notNull(),
    decision: text("decision").notNull(),
    source: text("source").notNull(),
    model: text("model"),
    probability: real("probability"),
    signals: text("signals"),
    promptVersion: text("prompt_version").notNull(),
    label: text("label"),
    reviewedBy: integer("reviewed_by"),
    reviewedAt: integer("reviewed_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("idx_moderation_audits_message").on(
      table.chatId,
      table.messageId
    ),
    index("idx_moderation_audits_review").on(
      table.chatId,
      table.label,
      table.createdAt
    ),
    index("idx_moderation_audits_created").on(table.createdAt),
  ]
);

/**
 * bot 自己的键值元数据，例如 RSS 上次执行时间。
 */
export const botMeta = sqliteTable("bot_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at").notNull(),
});
