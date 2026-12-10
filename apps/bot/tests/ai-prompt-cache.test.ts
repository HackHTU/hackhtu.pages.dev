/* oxlint-disable anti-slop/no-chained-type-assertions -- AI 绑定和数据库替身只覆盖本测试使用的接口。 */
import * as checks from "bun:test";

import type { Database } from "@hackhtu/db";

import { createChatEngine } from "../../../packages/ai/src/chat/engine";
import { runChat } from "../../../packages/ai/src/chat/run";
import type { AiConfig } from "../../../packages/ai/src/config";
import {
  buildDynamicContext,
  STATIC_SYSTEM_PROMPT,
} from "../../../packages/ai/src/context/prompt";

const config: AiConfig = {
  aiModel: "@cf/google/gemma-4-26b-a4b-it",
  aiTriageModel: "@cf/cloudflare/clef-omni",
  aiTriageThreshold: 0.5,
  aiModerationThreshold: 0.8,
  aiContextTokenLimit: 8000,
  aiMemoryLimit: 4000,
  aiReasoning: "off",
  aiCapabilities: ["text"],
  stickerSet: "test",
};

checks.test("正文禁止 Emoji，并明确允许 Telegram 富文本", () => {
  checks.expect(STATIC_SYSTEM_PROMPT).toContain("正文禁止使用任何 Emoji");
  checks.expect(STATIC_SYSTEM_PROMPT).toContain("Telegram 富文本");
  checks.expect(STATIC_SYSTEM_PROMPT).toContain("||剧透隐藏||");
  checks.expect(STATIC_SYSTEM_PROMPT).toContain("<sticker>emoji</sticker>");
});

checks.test(
  "动态背景变化不改变静态提示词、工具定义、历史前缀和 session affinity",
  async () => {
    const run = checks.mock(
      async (
        _model: string,
        _inputs: {
          messages: { role: string; content: string }[];
          tools: object[];
          reasoning_effort?: string | null;
          chat_template_kwargs?: { enable_thinking?: boolean };
        },
        _options?: { extraHeaders?: Record<string, string> }
      ) => ({
        choices: [{ message: { content: "你好喵～" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 100, completion_tokens: 5, total_tokens: 105 },
      })
    );

    // SAFETY: AI.run 为本地替身，数据库工具不会被本测试调用。
    const env = { AI: { run } } as unknown as Env;
    // SAFETY: 模型替身不调用工具，db 仅满足工具工厂的入参。
    const db = {} as Database;
    const engine = createChatEngine(env, config, -1001);

    const history = [
      { role: "user" as const, content: "你好" },
      { role: "assistant" as const, content: "你好喵～" },
    ];

    const firstContext = buildDynamicContext(config, {
      memory: "old-memory",
      stickers: [],
      now: 0,
    });

    const secondContext = buildDynamicContext(config, {
      memory: "new-memory",
      stickers: ["😀"],
      now: 60_000,
    });

    for (const dynamicContext of [firstContext, secondContext]) {
      // oxlint-disable-next-line no-await-in-loop -- 顺序对照同一会话的两次模型请求
      await runChat({
        engine,
        messages: history,
        dynamicContext,
        toolContext: { chatId: -1001, config, db, env },
        signal: AbortSignal.timeout(5000),
        onText: async () => {},
      });
    }

    const [first, second] = run.mock.calls;
    checks.expect(first[0]).toBe("@cf/google/gemma-4-26b-a4b-it");
    checks.expect(first[1]).not.toHaveProperty("reasoning_effort");
    checks.expect(first[1].chat_template_kwargs).toEqual({
      enable_thinking: false,
    });
    checks.expect(first[1].messages[0]).toEqual({
      role: "system",
      content: STATIC_SYSTEM_PROMPT,
    });
    checks
      .expect(first[1].messages.slice(0, -1))
      .toEqual(second[1].messages.slice(0, -1));
    checks.expect(first[1].tools).toEqual(second[1].tools);
    checks.expect(first[1].messages.at(-1)).toEqual({
      role: "user",
      content: firstContext,
    });
    checks.expect(second[1].messages.at(-1)).toEqual({
      role: "user",
      content: secondContext,
    });
    checks
      .expect(first[2]?.extraHeaders?.["x-session-affinity"])
      .toBe("chat--1001");
    checks
      .expect(second[2]?.extraHeaders?.["x-session-affinity"])
      .toBe("chat--1001");
  }
);
