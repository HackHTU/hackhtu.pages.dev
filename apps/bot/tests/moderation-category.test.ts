import * as checks from "bun:test";

import type { ModerationSignals } from "@hackhtu/ai";

import { moderationReasonOf } from "../src/features/moderation-category";

const signals: ModerationSignals = {
  fraudOrImpersonation: 0.8,
  gamblingPromotion: 0.95,
  illegalTrade: 0.1,
  religiousRecruitment: 0.2,
  repeatedSpam: 0.79,
};

checks.test("处置原因列出所有达到阈值的违规类别", () => {
  checks
    .expect(moderationReasonOf(signals, 0.8))
    .toBe("疑似诈骗/冒充、博彩推广违规（模型判定）");
});

checks.test("没有维度达到阈值时使用兜底原因", () => {
  checks
    .expect(moderationReasonOf(signals, 0.96))
    .toBe("疑似违规内容（模型判定）");
});
