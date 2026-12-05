import type { Bot } from "grammy";

import { logError, logWarn } from "../../../lib/log";
import { escapeHtml } from "../../../lib/text";
import { parseOutput } from "./directives";

const MAX_SEGMENTS = 6;
const RICH_MARKDOWN_LIMIT = 30_000;

export interface AiSentMessage {
  messageId: number;
  text: string;
}

const clip = (text: string): string =>
  text.length <= RICH_MARKDOWN_LIMIT
    ? text
    : `${text.slice(0, RICH_MARKDOWN_LIMIT)}…`;

const safeEdit = async (
  bot: Bot,
  chatId: number,
  messageId: number,
  text: string
): Promise<boolean> => {
  try {
    await bot.api.editMessageText(chatId, messageId, {
      markdown: clip(text),
    });

    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";

    if (message.includes("message is not modified")) {
      return true;
    }

    if (message.includes("message to edit not found")) {
      return false;
    }

    logError("ai.edit.failed", error, { chatId, messageId });

    return false;
  }
};

export const editText = async (
  bot: Bot,
  chatId: number,
  messageId: number,
  markdown: string
): Promise<void> => {
  if (markdown.trim().length === 0) {
    return;
  }

  await safeEdit(bot, chatId, messageId, markdown);
};

const sendRich = async (
  bot: Bot,
  chatId: number,
  markdown: string,
  replyToId?: number
): Promise<number | null> => {
  try {
    const sent = await bot.api.sendRichMessage(
      chatId,
      { markdown: clip(markdown) },
      replyToId === undefined
        ? {}
        : { reply_parameters: { message_id: replyToId } }
    );

    return sent.message_id;
  } catch (error) {
    logError("ai.send.failed", error, { chatId });

    return null;
  }
};

const safeDelete = async (
  bot: Bot,
  chatId: number,
  messageId: number
): Promise<void> => {
  try {
    await bot.api.deleteMessage(chatId, messageId);
  } catch {
    /* 消息可能已被编辑，忽略 */
  }
};

export interface SendOutputOptions {
  bot: Bot;
  chatId: number;
  /** 0 表示没有占位消息（私聊 draft 流）。 */
  placeholderId: number;
  replyToId?: number;
  /** 第一条文本已经由 draft 流发送。 */
  skipFirstText?: boolean;
  firstMessageId?: number;
  resolveSticker: (emoji: string) => Promise<string | null>;
}

/** 内部错误忽略后仍无输出时，只发送人设兜底，不暴露内部错误。 */
export const sendFallback = async (
  options: Pick<
    SendOutputOptions,
    "bot" | "chatId" | "placeholderId" | "replyToId"
  >
): Promise<void> => {
  const text = "奶龙说不出话了喵～";

  if (
    options.placeholderId > 0 &&
    (await safeEdit(options.bot, options.chatId, options.placeholderId, text))
  ) {
    return;
  }

  try {
    await options.bot.api.sendMessage(options.chatId, text, {
      reply_parameters:
        options.replyToId === undefined
          ? undefined
          : { message_id: options.replyToId },
    });
  } catch (error) {
    logError("ai.fallback.failed", error, { chatId: options.chatId });
  }
};

/** 仅用于生成异常：单个 spoiler 显示原始错误首行，不带人设文案。 */
export const sendReplyError = async (
  options: Pick<
    SendOutputOptions,
    "bot" | "chatId" | "placeholderId" | "replyToId"
  >,
  detail: string
): Promise<void> => {
  const summary = detail
    .trim()
    .split(/\r?\n/u)[0]
    .replaceAll(/https?:\/\/[^\s<>]+/giu, "[URL redacted]")
    .replaceAll(
      /\b(?:bot)?\d{5,}:[A-Za-z0-9_-]{20,}/gu,
      "[credential redacted]"
    )
    .replaceAll(/\bBearer\s+\S+/giu, "Bearer [credential redacted]")
    .slice(0, 800);

  const text = `<tg-spoiler>${escapeHtml(summary || "Unknown error.")}</tg-spoiler>`;

  if (options.placeholderId > 0) {
    try {
      await options.bot.api.editMessageText(
        options.chatId,
        options.placeholderId,
        text,
        { parse_mode: "HTML" }
      );

      return;
    } catch (error) {
      logError("ai.error.edit.failed", error, { chatId: options.chatId });
    }
  }

  try {
    await options.bot.api.sendMessage(options.chatId, text, {
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      reply_parameters:
        options.replyToId === undefined
          ? undefined
          : { message_id: options.replyToId },
    });
  } catch (error) {
    logError("ai.error.send.failed", error, { chatId: options.chatId });
  }
};

/**
 * 依次发送模型产出的多条消息，返回每条要写回历史的消息。
 * 文本按 Telegram rich message 的 Markdown 发送。
 */
// oxlint-disable-next-line complexity -- 需要覆盖文本/贴纸/占位消息/首条跳过等分支
export const sendOutput = async (
  options: SendOutputOptions,
  raw: string
): Promise<AiSentMessage[]> => {
  const actions = parseOutput(raw).flat().slice(0, MAX_SEGMENTS);
  const records: AiSentMessage[] = [];
  let emitted = 0;
  let { placeholderId } = options;

  let skipText =
    options.skipFirstText === true && options.firstMessageId !== undefined;

  // oxlint-disable-next-line react-doctor/async-await-in-loop -- 消息必须按顺序发送
  for (const action of actions) {
    if (action.type === "text") {
      const text = action.text.trim();

      if (text.length === 0) {
        continue;
      }

      if (skipText) {
        skipText = false;
        emitted += 1;
        records.push({ messageId: options.firstMessageId ?? 0, text });

        continue;
      }

      let sentId: number | null = null;

      if (emitted === 0 && placeholderId > 0) {
        // oxlint-disable-next-line no-await-in-loop -- 复用占位消息
        const edited = await safeEdit(
          options.bot,
          options.chatId,
          placeholderId,
          text
        );

        if (edited) {
          sentId = placeholderId;
        }
      } else {
        // oxlint-disable-next-line no-await-in-loop -- 顺序发送
        sentId = await sendRich(options.bot, options.chatId, text);
      }

      if (sentId !== null) {
        emitted += 1;
        records.push({ messageId: sentId, text });
      }
    } else {
      let fileId: string | null = null;

      try {
        // oxlint-disable-next-line no-await-in-loop, react-doctor/async-await-in-loop -- 顺序解析贴纸，失败不阻断后续正文
        fileId = await options.resolveSticker(action.emoji);
      } catch (error) {
        logError("ai.sticker.resolve.failed", error, {
          chatId: options.chatId,
        });
      }

      if (fileId === null) {
        continue;
      }

      if (emitted === 0 && placeholderId > 0) {
        // oxlint-disable-next-line no-await-in-loop -- 首条是贴纸时先删占位消息
        await safeDelete(options.bot, options.chatId, placeholderId);
        placeholderId = 0;
      }

      let sentId: number | null = null;

      try {
        // oxlint-disable-next-line no-await-in-loop -- 顺序发送贴纸
        const sent = await options.bot.api.sendSticker(
          options.chatId,
          fileId,
          options.replyToId === undefined
            ? {}
            : { reply_parameters: { message_id: options.replyToId } }
        );

        sentId = sent.message_id;
      } catch (error) {
        logError("ai.sticker.failed", error, { chatId: options.chatId });
      }

      if (sentId !== null) {
        emitted += 1;
        records.push({ messageId: sentId, text: `[表情 ${action.emoji}]` });
      }
    }
  }

  if (
    records.length === 0 &&
    !(options.skipFirstText === true && options.firstMessageId !== undefined)
  ) {
    logWarn("ai.output.empty", {
      chatId: options.chatId,
      actions: actions.length,
    });
    await sendFallback({ ...options, placeholderId });
  }

  return records;
};
