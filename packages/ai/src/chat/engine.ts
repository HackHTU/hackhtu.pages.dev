import type { LanguageModel } from "ai";
import { createWorkersAI } from "workers-ai-provider";

import type { AiConfig } from "../config";

export interface ChatEngine {
  model: LanguageModel;
}

/**
 * `reasoning_effort` 只接受 low/medium/high/null；
 * 默认取最低的 low，off/none 还需配合 enable_thinking=false 关闭思考。
 */
const asReasoningEffort = (raw: string): "low" | "medium" | "high" | null => {
  if (raw === "low" || raw === "medium" || raw === "high") {
    return raw;
  }

  if (raw === "off" || raw === "none") {
    return null;
  }

  return "low";
};

/**
 * Vercel AI SDK 的 Workers AI provider 直接走 `env.AI` 绑定，
 * 不需要 API Token，也不依赖 Workers 专属的 `agents`。
 *
 * `sessionAffinity` 让同一个群固定落到同一后端副本，
 * 配合静态系统提示词和 append-only 历史提升 prompt cache 命中。
 */
export const createChatEngine = (
  env: Env,
  config: AiConfig,
  chatId: number
): ChatEngine => {
  // oxlint-disable-next-line typescript/no-deprecated -- workers-ai-provider 是唯一不依赖 agents 的 AI 绑定 provider
  const workersai = createWorkersAI({ binding: env.AI });
  const reasoningEffort = asReasoningEffort(config.aiReasoning);

  const settings: NonNullable<Parameters<typeof workersai>[1]> = {
    sessionAffinity: `chat-${chatId}`,
  };

  // Gemma 用模板开关控制思考，不支持 reasoning_effort 档位。
  if (config.aiModel !== "@cf/google/gemma-4-26b-a4b-it") {
    settings.reasoning_effort = reasoningEffort;
  }

  if (reasoningEffort === null) {
    settings.chat_template_kwargs = { enable_thinking: false };
  }

  return {
    model: workersai(config.aiModel, settings),
  };
};
