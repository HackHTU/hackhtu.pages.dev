import type { Experimental_DecisionStatePart } from "ai";
import { experimental_decide } from "ai";

import type { AiConfig } from "../config";
import { createClefDecisionModel } from "./clef";

/**
 * 一次读取最近的聊天记录，同时判断回复意图和多个违规维度：
 *
 * 1. 要不要让奶龙回复；
 * 2. 是否涉及诈骗/冒充、博彩推广、非法交易、宗教招募或重复刷屏。
 *
 * 所有维度合并成一次 decision model 调用，并分别保存各维度概率。
 */

/** 人设写进 instruction，decision model 才知道「奶龙」平时怎么说话。 */
const PERSONA = [
  "奶龙是一只跟小七差不多高、表面软萌实则病娇抖S的拟人小龙兽，",
  "自称「奶龙」，说话句尾爱带「喵～」，很粘小七、容易吃醋。",
  "群友可能喊他「奶娃」，「龙龙」，「奶奶」等名称，还有可能喊「小七」，而且群友可能还找他帮忙比如查天气，查资料什么的",
  "它在群里像普通群友一样聊天，不是客服，也不是有问必答的助手。",
].join("");

const STATE_INSTRUCTIONS = [
  "下面本群最近的消息记录，一条消息一个部分，按时间顺序排列；",
  "最后一条带「候选消息」标记的是刚收到的消息。",
  "回答时要结合前面的上下文，但只判断候选消息这一条，不要回头改判历史消息。",
].join("");

const REPLY_INSTRUCTIONS = [
  PERSONA,
  STATE_INSTRUCTIONS,
  "判断奶龙是否应该回复候选消息：",
  "只要候选消息是在叫奶龙（「奶龙」以及「乃龙」「奈龙」「耐龙」「奶隆」「nǎi long」等同音、近音写法都算），",
  "或者在向它提问、求助、需要情感回应、明显等它接梗吐槽、涉及它记住过的事情，就回复。",
  "候选消息可能是语音转写，会有同音字或断句错误：名字写法不一样也算在叫它，按意思判断。",
  "群友之间正常闲聊、寒暄、发图、互相对话、广告、系统提示都不要回复。",
].join("");

/** 持久化到审核记录，维度或判定说明变更时递增。 */
export const MODERATION_PROMPT_VERSION = "dimensions-v1";

const FRAUD_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "诈骗/冒充维度：只判断候选消息是否正在实施或推广明确欺骗行为，例如冒充 Telegram、学校或群管理方骗取账号、验证码、转账，钓鱼、刷单返利、假客服、杀猪盘，或通过虚假承诺骗钱。",
  "普通交易、普通收款请求、红包、玩笑、反诈提醒和引用曝光本身不构成诈骗；需要明确的欺骗、冒充或骗取财物行为。",
].join("\n");

const GAMBLING_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "博彩推广维度：只判断候选消息是否实际推广或招揽博彩、赌场、六合彩等赌博活动，例如给出开户链接、邀请码、下注渠道或诱导入群参与。",
  "一般讨论、新闻转述、反诈提醒、批评曝光、玩梗或仅提到相关词语不算推广；要有实际招揽参与的行为。",
].join("\n");

const ILLEGAL_TRADE_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "非法交易/宣传维度：只判断候选消息是否具体交易、招揽或传播明显违法的商品或服务，例如毒品、枪支、盗取的个人信息、招嫖、涉及未成年人的色情内容、恶意软件，或恐怖主义和极端主义宣传。",
  "法律或新闻讨论、求助、反诈提醒、引用曝光、普通广告、二手交易及证据不足的消息不属于此维度。",
].join("\n");

const RELIGIOUS_RECRUITMENT_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "宗教招募维度：只判断候选消息是否以宗教名义主动招募成员、要求联系或收集联系方式并引导加入组织。",
  "一般宗教话题、节日、习俗、个人信仰分享或中性讨论不算招募；需要明确招募或收集联系信息的行为。",
].join("\n");

const REPEATED_SPAM_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "重复刷屏维度：结合最近消息判断候选消息是否由同一发送者短时间内重复发送，形成明显刷屏或广告轰炸。",
  "自然重复、引用他人消息、正常补充说明或不同人讨论同一话题不算刷屏；上下文不足时判 false。",
].join("\n");

const MODERATION_QUESTIONS = {
  fraudOrImpersonation: {
    type: "boolean",
    instructions: FRAUD_INSTRUCTIONS,
  },
  gamblingPromotion: {
    type: "boolean",
    instructions: GAMBLING_INSTRUCTIONS,
  },
  illegalTrade: {
    type: "boolean",
    instructions: ILLEGAL_TRADE_INSTRUCTIONS,
  },
  religiousRecruitment: {
    type: "boolean",
    instructions: RELIGIOUS_RECRUITMENT_INSTRUCTIONS,
  },
  repeatedSpam: {
    type: "boolean",
    instructions: REPEATED_SPAM_INSTRUCTIONS,
  },
} as const;

export type ModerationSignals = {
  [Dimension in keyof typeof MODERATION_QUESTIONS]: number;
};

export interface TriageResult {
  reply: boolean;
  violation: boolean;
  violationProbability: number;
  violationSignals: ModerationSignals;
  model: string;
  promptVersion: string;
}

export const classifyModerationSignals = (
  signals: ModerationSignals,
  threshold: number
): Pick<TriageResult, "violation" | "violationProbability"> => {
  const violationProbability = Math.max(...Object.values(signals));

  return {
    violation: Object.values(signals).some(
      (probability) => probability >= threshold
    ),
    violationProbability,
  };
};

export interface TriageImage {
  base64: string;
  contentType: string;
}

/** decision model 的输入：历史消息若干条 + 最后一条候选消息。 */
export interface TriageInput {
  /** 上下文消息，按时间顺序，每条一行聊天记录。 */
  history: string[];
  /** 刚收到的候选消息。 */
  candidate: string;
  /** 候选消息是不是语音转写（提示模型容忍同音字）。 */
  voice: boolean;
  /** 当前消息中的图片；仅发送给模型，不会写入审核数据库。 */
  images?: TriageImage[];
}

/** 历史一条一个 part，候选消息带标记放在最后。 */
const buildStateParts = (
  input: TriageInput
): Experimental_DecisionStatePart[] => [
  ...input.history.map((text) => ({ type: "text" as const, text })),
  {
    type: "text",
    text: input.voice
      ? `[候选消息]（语音转写，可能有同音字）${input.candidate}`
      : `[候选消息] ${input.candidate}`,
  },
  ...(input.images ?? []).map((image) => ({
    type: "file" as const,
    data: image.base64,
    mediaType: image.contentType,
  })),
];

export const triageMessage = async (
  env: Env,
  config: AiConfig,
  input: TriageInput
): Promise<TriageResult> => {
  const result = await experimental_decide({
    model: createClefDecisionModel(env.AI, config.aiTriageModel),
    state: buildStateParts(input),
    questions: {
      reply: {
        type: "boolean",
        instructions: REPLY_INSTRUCTIONS,
      },
      ...MODERATION_QUESTIONS,
    },
    abortSignal: AbortSignal.timeout(8000),
  });

  const violationSignals: ModerationSignals = {
    fraudOrImpersonation: result.answers.fraudOrImpersonation.probability,
    gamblingPromotion: result.answers.gamblingPromotion.probability,
    illegalTrade: result.answers.illegalTrade.probability,
    religiousRecruitment: result.answers.religiousRecruitment.probability,
    repeatedSpam: result.answers.repeatedSpam.probability,
  };

  const moderation = classifyModerationSignals(
    violationSignals,
    config.aiModerationThreshold
  );

  return {
    reply: result.answers.reply.probability >= config.aiTriageThreshold,
    ...moderation,
    violationSignals,
    model: config.aiTriageModel,
    promptVersion: MODERATION_PROMPT_VERSION,
  };
};
