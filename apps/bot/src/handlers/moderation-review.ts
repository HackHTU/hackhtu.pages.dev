import type { Database } from "@hackhtu/db";
import { InlineKeyboard } from "grammy";
import type { Bot } from "grammy";
import type { CallbackQuery, Message } from "grammy/types";
import { z } from "zod";

import {
  labelModerationAudit,
  nextPendingModerationAudit,
} from "../features/moderation-audit";
import { logWarn } from "../lib/log";
import { adminIds } from "../lib/telegram";
import { escapeHtml } from "../lib/text";

const REVIEW_CALLBACK = /^audit:(?<id>\d+):(?<label>violation|allowed)$/u;
const signalSchema = z.record(z.string(), z.number());

const SIGNAL_LABELS = new Map([
  ["fraudOrImpersonation", "诈骗/冒充"],
  ["gamblingPromotion", "博彩推广"],
  ["illegalTrade", "非法交易"],
  ["religiousRecruitment", "宗教招募"],
  ["repeatedSpam", "重复刷屏"],
]);

const parsedContext = (raw: string): string[] => {
  try {
    const value: unknown = JSON.parse(raw);

    return Array.isArray(value)
      ? value.filter((line): line is string => typeof line === "string")
      : [];
  } catch {
    return [];
  }
};

const signalSummary = (raw: string | null): string => {
  if (raw === null) {
    return "无";
  }

  try {
    const parsed = signalSchema.safeParse(JSON.parse(raw));

    if (!parsed.success) {
      return "无";
    }

    return Object.entries(parsed.data)
      .map(
        ([name, score]) =>
          `${SIGNAL_LABELS.get(name) ?? name} ${score.toFixed(2)}`
      )
      .join(" · ");
  } catch {
    return "无";
  }
};

const showNextReview = async (
  bot: Bot,
  db: Database,
  chatId: number,
  replyToMessageId?: number
): Promise<void> => {
  const row = await nextPendingModerationAudit(db, chatId);

  if (row === null) {
    const options: Parameters<Bot["api"]["sendMessage"]>[2] = {};

    if (replyToMessageId !== undefined) {
      options.reply_parameters = { message_id: replyToMessageId };
    }

    await bot.api.sendMessage(chatId, "当前没有待审核样本。", options);

    return;
  }

  const context = parsedContext(row.context).slice(-3);

  const excerpt = [...context, `候选消息：${row.candidate}`]
    .join("\n")
    .slice(0, 700);

  const source = row.source === "keyword" ? "关键词规则" : "模型";

  const probability =
    row.probability === null ? "无" : row.probability.toFixed(3);

  const details = [
    `<b>待审核 #${row.id}</b>（${source}判定：${row.decision === "violation" ? "违规" : "放行"}）`,
    `模型：${escapeHtml(row.model ?? "无")}；违规概率：${probability}；提示版本：${escapeHtml(row.promptVersion)}`,
    `维度分数：${escapeHtml(signalSummary(row.signals))}`,
    `<tg-spoiler>${escapeHtml(excerpt)}</tg-spoiler>`,
    "请判断原消息是否违规；标注只用于评估，不会改变警告或封禁。",
  ].join("\n");

  const keyboard = new InlineKeyboard()
    .text("确认违规", `audit:${row.id}:violation`)
    .text("确认允许 / 误报", `audit:${row.id}:allowed`);

  const options: Parameters<Bot["api"]["sendMessage"]>[2] = {
    parse_mode: "HTML",
    reply_markup: keyboard,
  };

  if (replyToMessageId !== undefined) {
    options.reply_parameters = { message_id: replyToMessageId };
  }

  await bot.api.sendMessage(chatId, details, options);
};

export const handleReviewCommand = async (
  bot: Bot,
  db: Database,
  msg: Message
): Promise<void> => {
  await showNextReview(bot, db, msg.chat.id, msg.message_id);
};

export const handleModerationReviewCallback = async (
  bot: Bot,
  db: Database,
  query: CallbackQuery
): Promise<boolean> => {
  const match = REVIEW_CALLBACK.exec(query.data ?? "");

  if (match === null) {
    return false;
  }

  const chatId = query.message?.chat.id;
  const messageId = query.message?.message_id;
  const rawLabel = match.groups?.label;

  if (rawLabel !== "violation" && rawLabel !== "allowed") {
    return false;
  }

  const auditId = Number(match.groups?.id);
  const label = rawLabel;

  if (chatId === undefined || messageId === undefined) {
    await bot.api.answerCallbackQuery(query.id, {
      text: "这条审核消息已不可用。",
      show_alert: true,
    });

    return true;
  }

  const admins = await adminIds(bot, chatId);

  if (admins === null || !admins.has(query.from.id)) {
    await bot.api.answerCallbackQuery(query.id, {
      text: "只有群管理员可以标注审核结果。",
      show_alert: true,
    });

    return true;
  }

  const saved = await labelModerationAudit(
    db,
    auditId,
    chatId,
    label,
    query.from.id
  );

  if (!saved) {
    await bot.api.answerCallbackQuery(query.id, {
      text: "样本已标注或已过期。",
      show_alert: true,
    });

    return true;
  }

  await bot.api.answerCallbackQuery(query.id, {
    text: label === "violation" ? "已标注为违规。" : "已标注为允许 / 误报。",
  });

  try {
    await bot.api.editMessageReplyMarkup(chatId, messageId);
  } catch (error) {
    logWarn("moderation.audit.keyboard.failed", { chatId, messageId }, error);
  }

  await showNextReview(bot, db, chatId);

  return true;
};
