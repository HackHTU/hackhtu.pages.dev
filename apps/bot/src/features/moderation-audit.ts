import { moderationAudits } from "@hackhtu/db";
import type { Database } from "@hackhtu/db";
import { and, asc, eq, isNull, lt } from "drizzle-orm";

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const ALLOWED_SAMPLE_DENOMINATOR = 20;
const CONTEXT_LIMIT = 5;
const CONTEXT_LINE_LIMIT = 800;
const CANDIDATE_LIMIT = 4000;

export type ModerationAuditDecision = "violation" | "allowed";

export type ModerationAuditSource = "keyword" | "model";

export interface ModerationAuditInput {
  chatId: number;
  messageId: number;
  userId?: number;
  candidate: string;
  context: string[];
  decision: ModerationAuditDecision;
  source: ModerationAuditSource;
  model?: string;
  probability?: number;
  signals?: Record<string, number>;
  promptVersion: string;
}

export const shouldSampleAllowedAudit = (
  chatId: number,
  messageId: number
): boolean => {
  const key = `${chatId}:${messageId}`;
  let hash = 0;

  for (const character of key) {
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 2_147_483_647;
  }

  return hash % ALLOWED_SAMPLE_DENOMINATOR === 0;
};

/** 去掉聊天记录行头中的 Telegram 用户/消息数字 ID，避免重复存储标识符。 */
const anonymizeLogIds = (text: string): string =>
  text.replaceAll(/\(\d+,#\d+\)/gu, "(用户,#消息)");

const pruneExpiredAudits = async (db: Database, now: number): Promise<void> => {
  await db
    .delete(moderationAudits)
    .where(lt(moderationAudits.createdAt, now - RETENTION_MS));
};

/**
 * 记录所有违规判定，以及按稳定哈希抽取的 5% 放行样本。
 * 重复 webhook 以群 ID + 消息 ID 去重；媒体字节和联系人号码不会写入。
 */
export const saveModerationAudit = async (
  db: Database,
  input: ModerationAuditInput,
  now = Date.now()
): Promise<boolean> => {
  if (
    input.decision === "allowed" &&
    !shouldSampleAllowedAudit(input.chatId, input.messageId)
  ) {
    return false;
  }

  await pruneExpiredAudits(db, now);

  const context = input.context
    .slice(-CONTEXT_LIMIT)
    .map((line) => anonymizeLogIds(line).slice(0, CONTEXT_LINE_LIMIT));

  await db
    .insert(moderationAudits)
    .values({
      chatId: input.chatId,
      messageId: input.messageId,
      userId: input.userId ?? null,
      candidate: anonymizeLogIds(input.candidate).slice(0, CANDIDATE_LIMIT),
      context: JSON.stringify(context),
      decision: input.decision,
      source: input.source,
      model: input.model ?? null,
      probability: input.probability ?? null,
      signals:
        input.signals === undefined ? null : JSON.stringify(input.signals),
      promptVersion: input.promptVersion,
      label: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
    })
    .onConflictDoNothing({
      target: [moderationAudits.chatId, moderationAudits.messageId],
    });

  return true;
};

export const nextPendingModerationAudit = async (
  db: Database,
  chatId: number,
  now = Date.now()
) => {
  await pruneExpiredAudits(db, now);

  const [row] = await db
    .select()
    .from(moderationAudits)
    .where(
      and(eq(moderationAudits.chatId, chatId), isNull(moderationAudits.label))
    )
    .orderBy(asc(moderationAudits.createdAt), asc(moderationAudits.id))
    .limit(1);

  return row ?? null;
};

export const labelModerationAudit = async (
  db: Database,
  id: number,
  chatId: number,
  label: ModerationAuditDecision,
  reviewerId: number,
  now = Date.now()
): Promise<boolean> => {
  await pruneExpiredAudits(db, now);

  const updated = await db
    .update(moderationAudits)
    .set({ label, reviewedBy: reviewerId, reviewedAt: now })
    .where(
      and(
        eq(moderationAudits.id, id),
        eq(moderationAudits.chatId, chatId),
        isNull(moderationAudits.label)
      )
    )
    .returning({ id: moderationAudits.id });

  return updated.length > 0;
};
