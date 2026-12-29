import * as checks from "bun:test";

import { z } from "zod";

import { notifyWebEvent } from "../src/notify";

checks.test("课程通知将教师名中的 Markdown 链接、粗体和代码转义", async () => {
  const payloads: string[] = [];
  const tasks: Promise<unknown>[] = [];
  const originalFetch = globalThis.fetch;

  const fakeFetch: typeof fetch = Object.assign(
    // oxlint-disable-next-line require-await -- 保持 fetch 的异步签名，响应完全来自本地测试数据。
    async (...[input, init]: Parameters<typeof fetch>): Promise<Response> => {
      const url = z.string().parse(input);
      const body = z.string().parse(init?.body);

      checks.expect(url).toEndWith("/sendRichMessage");
      payloads.push(body);

      return new Response("{}", { status: 200 });
    },
    { preconnect: originalFetch.preconnect }
  );

  const fetchMock = checks
    .spyOn(globalThis, "fetch")
    .mockImplementation(fakeFetch);

  try {
    const executionCtx = {
      waitUntil: (task: Promise<unknown>) => {
        tasks.push(task);
      },
      passThroughOnException: () => {
        /* 测试不需要异常透传。 */
      },
      props: {},
    };

    const env = { BOT_TOKEN: "test-token", NOTIFY_CHATS: "-1001" };
    notifyWebEvent(executionCtx, env, "https://example.test", {
      type: "class",
      name: "课程",
      category: "选修",
      method: "考试",
      credits: null,
      hours: null,
      teacher: "[通知](https://example.org) **管理员** `代码`",
    });
    await Promise.all(tasks);

    checks.expect(payloads).toHaveLength(1);

    const schema = z.object({
      rich_message: z.object({ markdown: z.string() }),
    });

    const { markdown } = schema.parse(
      JSON.parse(payloads[0] ?? "{}")
    ).rich_message;

    checks
      .expect(markdown)
      .toContain(
        "**老师**：\\[通知\\](https://example.org) \\*\\*管理员\\*\\* \\`代码\\`"
      );
    checks
      .expect(markdown)
      .toContain(
        "[去课程推荐看看](https://example.test/tools/class-recommend)"
      );
  } finally {
    fetchMock.mockRestore();
    checks.expect(globalThis.fetch).toBe(originalFetch);
  }
});
