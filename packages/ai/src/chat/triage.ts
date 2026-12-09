import type { Experimental_DecisionStatePart } from "ai";
import { experimental_decide } from "ai";

import type { AiConfig } from "../config";
import { createClefDecisionModel } from "./clef";

/**
 * 一次读取最近的聊天记录，同时判断两件事：
 *
 * 1. 要不要让奶龙回复（是不是在叫它 / 需不需要它接话）；
 * 2. 刚收到的消息是否违规（博彩、病毒、诈骗、刷屏等需要处置的内容）。
 *
 * 两个问题合并成一次 decision model 调用，避免每条消息跑两遍模型。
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

/** 持久化到审核记录，提示词变更时递增。 */
export const MODERATION_PROMPT_VERSION = "binary-v1";

/** 违规判断独立为二元问题，不与回复意图共用阈值。 */
const MODERATION_INSTRUCTIONS = [
  STATE_INSTRUCTIONS,
  "只判断候选消息本身是否属于应自动处置的明确违规行为，不要仅凭敏感词或话题作判断。",
  "应判违规的情形包括：实际推广博彩；冒充 Telegram、学校或群管理方骗取验证码、账号或转账；明确实施钓鱼、诈骗或骗钱引流；以诈骗方式招揽上门服务；以招募、收集联系方式为目的的宗教引流；结合上下文可确认的短时间重复刷屏；以及其他明确违法且可执行的交易或招揽。",
  "以下通常判为不违规：普通聊天、普通广告、二手交易、一般群邀请、合法成人向内容、玩梗和情绪表达、反诈提醒或引用曝光、一般宗教讨论。被引用或转发的违规话术若是在提醒、批评或曝光，也不算发送者在推广。",
  "证据不足时判为不违规；不要因为候选消息是在 @ 奶龙或回复奶龙时发送，就跳过本次违规判断。",
].join("\n");

export interface TriageResult {
  reply: boolean;
  violation: boolean;
  violationProbability: number;
  model: string;
  promptVersion: string;
}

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
      moderation: {
        type: "boolean",
        instructions: MODERATION_INSTRUCTIONS,
      },
    },
    abortSignal: AbortSignal.timeout(8000),
  });

  return {
    reply: result.answers.reply.probability >= config.aiTriageThreshold,
    violation:
      result.answers.moderation.probability >= config.aiModerationThreshold,
    violationProbability: result.answers.moderation.probability,
    model: config.aiTriageModel,
    promptVersion: MODERATION_PROMPT_VERSION,
  };
};
