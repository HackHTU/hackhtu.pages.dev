import type { ModerationSignals } from "@hackhtu/ai";

const SIGNAL_LABELS = [
  ["fraudOrImpersonation", "诈骗/冒充"],
  ["gamblingPromotion", "博彩推广"],
  ["illegalTrade", "非法交易"],
  ["religiousRecruitment", "宗教招募"],
  ["repeatedSpam", "重复刷屏"],
] as const satisfies readonly [keyof ModerationSignals, string][];

export const moderationReasonOf = (
  signals: ModerationSignals,
  threshold: number
): string => {
  const categories = SIGNAL_LABELS.flatMap(([dimension, label]) =>
    signals[dimension] >= threshold ? [label] : []
  );

  return categories.length > 0
    ? `疑似${categories.join("、")}违规（模型判定）`
    : "疑似违规内容（模型判定）";
};
