import type { Database } from "@hackhtu/db";
import type { Bot } from "grammy";
import type { Message } from "grammy/types";

import { displayName, mention } from "../../handlers/verification-shared";
import { logInfo, logWarn } from "../../lib/log";
import {
  clearStrikes,
  moderationKeyboard,
  recordStrike,
  WARN_LIMIT,
} from "../../lib/strikes";
import { adminIds, kickMember } from "../../lib/telegram";

/**
 * 同一个人两次头像提醒之间至少隔多久。
 *
 * 群里聊得勤的人可能一分钟发好几条，不设窗口的话三次提醒会瞬间攒满；
 * 6 小时一次既能持续督促，又不会误踢正常用户。
 */
const WARN_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * 私聊验证通过时的头像提示。
 *
 * 通过群验证后立刻查一次个人头像；没设置就在私聊里提前告知群规，
 * 不记警告计数——群内的删消息提醒和计数仍由 checkAvatar 负责。
 * 查询失败时静默跳过，避免误报。
 */
export const notifyMissingAvatarInPrivate = async (
  bot: Bot,
  userId: number
): Promise<void> => {
  let totalCount: number;

  try {
    const photos = await bot.api.getUserProfilePhotos(userId, { limit: 1 });
    totalCount = photos.total_count;
  } catch (error) {
    logWarn("profile.avatar.query.failed", { chatId: userId, userId }, error);

    return;
  }

  if (totalCount > 0) {
    return;
  }

  try {
    await bot.api.sendMessage(
      userId,
      [
        "你的头像还是空的，请设置头像后再发言。",
        "群规：发言没头像会被删掉消息并提醒，累计 3 次提醒还没设置会被移出群聊。",
      ].join("\n")
    );
    logInfo("profile.avatar.private.reminded", { userId });
  } catch (error) {
    logWarn("profile.avatar.private.send.failed", { userId }, error);
  }
};

/**
 * 群消息发送者的头像检查（查的是个人头像，不是群头像）。
 *
 * 谁在群里发言就查一次，头像为空时先删掉这条消息，再：
 * 1. 前两次在群里 @ 他提醒，并挂「解除警告 / 解除封禁 / 踢出群聊」按钮；
 * 2. 第 3 次直接移出群聊。
 *
 * 管理员跳过；查不到头像（隐私设置或接口异常）时也跳过，避免误伤。
 *
 * 返回 true 表示这条消息已经被删除并提醒过，调用方不要再继续处理它。
 */
export const checkAvatar = async (
  bot: Bot,
  db: Database,
  msg: Message
): Promise<boolean> => {
  const sender = msg.from;

  if (sender === undefined || sender.is_bot) {
    return false;
  }

  let totalCount: number;

  try {
    const photos = await bot.api.getUserProfilePhotos(sender.id, { limit: 1 });
    totalCount = photos.total_count;
  } catch (error) {
    logWarn(
      "profile.avatar.query.failed",
      { chatId: msg.chat.id, userId: sender.id },
      error
    );

    return false;
  }

  if (totalCount > 0) {
    return false;
  }

  const admins = await adminIds(bot, msg.chat.id);

  if (admins === null || admins.has(sender.id)) {
    return false;
  }

  const strikes = await recordStrike(
    db,
    msg.chat.id,
    sender.id,
    WARN_WINDOW_MS
  );

  if (strikes === null) {
    return false;
  }

  // 和违规处置一致：先删除触发检查的消息，再发提醒。
  try {
    await bot.api.deleteMessage(msg.chat.id, msg.message_id);
  } catch (error) {
    logWarn(
      "profile.avatar.delete.failed",
      { chatId: msg.chat.id, userId: sender.id },
      error
    );
  }

  const name = displayName(sender);
  const keyboard = moderationKeyboard(msg.chat.id, sender.id, true);

  logInfo("profile.avatar.missing", {
    chatId: msg.chat.id,
    userId: sender.id,
    strikes,
  });

  if (strikes < WARN_LIMIT) {
    await bot.api.sendMessage(
      msg.chat.id,
      [
        `⚠️ ${mention(sender.id, name)} 你的头像还是空的（第 ${strikes}/${WARN_LIMIT} 次提醒），这条消息已删除。`,
        "麻烦先设置好头像再发言；累计 3 次提醒还为空，会被移出群聊。",
      ].join("\n"),
      { parse_mode: "HTML", reply_markup: keyboard }
    );

    return true;
  }

  try {
    await kickMember(bot, msg.chat.id, sender.id);
    // 踢出即为处罚完成，计数清零；重新进群后从头开始提醒。
    await clearStrikes(db, msg.chat.id, sender.id);
  } catch (error) {
    logWarn(
      "profile.avatar.kick.failed",
      { chatId: msg.chat.id, userId: sender.id },
      error
    );
    await bot.api.sendMessage(
      msg.chat.id,
      `⚠️ ${name} 头像一直为空，但移出群聊失败，请管理员手动处理。`,
      { reply_markup: keyboard }
    );

    return true;
  }

  await bot.api.sendMessage(
    msg.chat.id,
    `⛔ ${name} 头像一直没设置，已提醒 ${strikes} 次，已移出群聊。`,
    { reply_markup: keyboard }
  );

  return true;
};
