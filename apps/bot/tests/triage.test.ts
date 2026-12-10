import * as checks from "bun:test";

import { classifyModerationSignals } from "@hackhtu/ai";
import type { ModerationSignals } from "@hackhtu/ai";

const signals = (value: number): ModerationSignals => ({
  fraudOrImpersonation: value,
  gamblingPromotion: value,
  illegalTrade: value,
  religiousRecruitment: value,
  repeatedSpam: value,
});

checks.test("维度概率之和不会叠加成违规，只比较单项阈值", () => {
  const result = classifyModerationSignals(
    {
      ...signals(0.2),
      fraudOrImpersonation: 0.45,
      gamblingPromotion: 0.45,
    },
    0.8
  );

  checks.expect(result.violation).toBe(false);
  checks.expect(result.violationProbability).toBe(0.45);
});

checks.test("单个维度达到 0.8 阈值才判违规", () => {
  checks
    .expect(classifyModerationSignals(signals(0.7999), 0.8).violation)
    .toBe(false);
  checks
    .expect(classifyModerationSignals(signals(0.8), 0.8).violation)
    .toBe(true);
});
