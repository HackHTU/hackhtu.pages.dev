/* oxlint-disable anti-slop/no-chained-type-assertions -- 测试替身只实现被测路径所用的接口。 */
import * as checks from "bun:test";

import type { Bot } from "grammy";

import { sendOutput, sendReplyError } from "../src/features/ai/output/send";

type SendMessageOptions = Parameters<Bot["api"]["sendMessage"]>[2];

type EditMessageOptions = Parameters<Bot["api"]["editMessageText"]>[3];

const setup = (placeholderId = 0) => {
  const api = {
    sendMessage: checks.mock(
      async (_chatId: number, _text: string, _options: SendMessageOptions) => ({
        message_id: 100,
      })
    ),
    editMessageText: checks.mock(
      async (
        _chatId: number,
        _messageId: number,
        _text: string,
        _options: EditMessageOptions
      ) => true
    ),
    sendRichMessage: checks.mock(
      async (
        _chatId: number,
        _content: { markdown: string },
        _options?: { reply_parameters?: { message_id: number } }
      ) => ({
        message_id: 101,
      })
    ),
    sendSticker: checks.mock(async (_chatId: number, _fileId: string) => ({
      message_id: 102,
    })),
    deleteMessage: checks.mock(
      async (_chatId: number, _messageId: number) => true
    ),
  };

  // SAFETY: 所有发送/编辑均由替身记录，不会访问 Telegram。
  const bot = { api } as unknown as Bot;

  const options = {
    bot,
    chatId: -1001,
    placeholderId,
    replyToId: 42,
    resolveSticker: async () => null,
  };

  return { api, options };
};

checks.test(
  "生成报错回复原消息，错误摘要包在 Telegram spoiler 内",
  async () => {
    const { api, options } = setup();

    const detail =
      "4006: you have used up your daily free allocation of 10,000 neurons";

    await sendReplyError(options, detail);

    checks.expect(api.sendMessage.mock.calls).toEqual([
      [
        -1001,
        `<tg-spoiler>${detail}</tg-spoiler>`,
        {
          parse_mode: "HTML",
          link_preview_options: { is_disabled: true },
          reply_parameters: { message_id: 42 },
        },
      ],
    ]);
    checks.expect(api.editMessageText).not.toHaveBeenCalled();
  }
);

checks.test(
  "已有群聊占位或私聊流式消息时，原地编辑为带 spoiler 的错误",
  async () => {
    const { api, options } = setup(77);
    await sendReplyError(options, "The operation timed out.");

    checks
      .expect(api.editMessageText.mock.calls)
      .toEqual([
        [
          -1001,
          77,
          "<tg-spoiler>The operation timed out.</tg-spoiler>",
          { parse_mode: "HTML" },
        ],
      ]);
    checks.expect(api.sendMessage).not.toHaveBeenCalled();
  }
);

checks.test("错误消息被删除导致编辑失败时，重新发送错误通知", async () => {
  const { api, options } = setup(77);
  api.editMessageText.mockImplementation(async () => {
    throw new Error("message to edit not found");
  });
  await sendReplyError(options, "Generation failed.");

  checks.expect(api.sendMessage).toHaveBeenCalledTimes(1);
});

checks.test("错误中的 HTML 被转义，不发送堆栈", async () => {
  const { api, options } = setup();
  await sendReplyError(options, '<b>bad & "input"</b>\n    at private-stack');

  checks
    .expect(api.sendMessage.mock.calls[0][1])
    .toBe(
      "<tg-spoiler>&lt;b&gt;bad &amp; &quot;input&quot;&lt;/b&gt;</tg-spoiler>"
    );
});

checks.test(
  "错误中的请求 URL、Telegram token 和 Bearer 凭据被隐藏",
  async () => {
    const { api, options } = setup();
    await sendReplyError(
      options,
      `failed https://example.com/webhook/private?token=secret bot123456:${"a".repeat(30)} Bearer secret-token`
    );
    const [[, text]] = api.sendMessage.mock.calls;

    checks.expect(text).toContain("[URL redacted]");
    checks.expect(text).toContain("[credential redacted]");
    checks.expect(text).not.toContain("secret");
    checks.expect(text).not.toContain("123456");
  }
);

checks.test("错误摘要有长度上限，空摘要也有兜底", async () => {
  const { api, options } = setup();
  await sendReplyError(options, "E".repeat(2000));
  checks
    .expect(api.sendMessage.mock.calls[0][1])
    .toBe(`<tg-spoiler>${"E".repeat(800)}</tg-spoiler>`);

  await sendReplyError(options, " ");
  checks
    .expect(api.sendMessage.mock.calls[1][1])
    .toBe("<tg-spoiler>Unknown error.</tg-spoiler>");
});

checks.test("空输出发送人设兜底，不发送内部错误或写入模型历史", async () => {
  const { api, options } = setup();
  const records = await sendOutput(options, "");

  checks.expect(records).toEqual([]);
  checks
    .expect(api.sendMessage.mock.calls)
    .toEqual([
      [-1001, "奶龙说不出话了喵～", { reply_parameters: { message_id: 42 } }],
    ]);
  checks.expect(api.sendRichMessage).not.toHaveBeenCalled();
  checks.expect(api.editMessageText).not.toHaveBeenCalled();
});

checks.test("只输出无法匹配的贴纸时，最后才发送人设兜底", async () => {
  const { api, options } = setup();
  await sendOutput(options, "<sticker>😀</sticker>");

  checks
    .expect(api.sendMessage.mock.calls)
    .toEqual([
      [-1001, "奶龙说不出话了喵～", { reply_parameters: { message_id: 42 } }],
    ]);
  checks.expect(api.sendRichMessage).not.toHaveBeenCalled();
  checks.expect(api.editMessageText).not.toHaveBeenCalled();
});

checks.test("正文发送失败且无其他输出时，只发送人设兜底", async () => {
  const { api, options } = setup();
  api.sendRichMessage.mockImplementation(async () => {
    throw new Error("Bad Request: message to be replied not found");
  });
  const records = await sendOutput(options, "你好喵～");

  checks.expect(records).toEqual([]);
  checks
    .expect(api.sendMessage.mock.calls)
    .toEqual([
      [-1001, "奶龙说不出话了喵～", { reply_parameters: { message_id: 42 } }],
    ]);
  checks.expect(api.editMessageText).not.toHaveBeenCalled();
});

checks.test("贴纸未匹配但后续正文成功，不补发兜底", async () => {
  const { api, options } = setup();
  const records = await sendOutput(options, "<sticker>😀</sticker>你好喵～");

  checks.expect(records).toEqual([{ messageId: 101, text: "你好喵～" }]);
  checks.expect(api.sendMessage).not.toHaveBeenCalled();
});

checks.test("贴纸解析异常被忽略，继续发送后续正文", async () => {
  const { api, options } = setup();

  const records = await sendOutput(
    {
      ...options,
      resolveSticker: async () => {
        throw new Error("sticker lookup failed");
      },
    },
    "<sticker>😀</sticker>你好喵～"
  );

  checks.expect(records).toEqual([{ messageId: 101, text: "你好喵～" }]);
  checks.expect(api.sendMessage).not.toHaveBeenCalled();
});

checks.test("第一段正文发送失败后继续发送下一段，成功后不补兜底", async () => {
  const { api, options } = setup();
  api.sendRichMessage.mockImplementationOnce(async () => {
    throw new Error("send failed");
  });
  const records = await sendOutput(options, "第一段<msg:break>第二段");

  checks.expect(records).toEqual([{ messageId: 101, text: "第二段" }]);
  checks.expect(api.sendRichMessage).toHaveBeenCalledTimes(2);
  checks.expect(api.sendMessage).not.toHaveBeenCalled();
});

checks.test("贴纸发送失败且没有正文，只发送人设兜底", async () => {
  const { api, options } = setup();
  api.sendSticker.mockImplementation(async () => {
    throw new Error("sticker send failed");
  });

  const records = await sendOutput(
    { ...options, resolveSticker: async () => "file-id" },
    "<sticker>😀</sticker>"
  );

  checks.expect(records).toEqual([]);
  checks
    .expect(api.sendMessage.mock.calls)
    .toEqual([
      [-1001, "奶龙说不出话了喵～", { reply_parameters: { message_id: 42 } }],
    ]);
});

checks.test(
  "删除占位后贴纸发送失败，后续正文新建消息，不编辑已删除消息",
  async () => {
    const { api, options } = setup(77);
    api.sendSticker.mockImplementation(async () => {
      throw new Error("sticker send failed");
    });

    const records = await sendOutput(
      { ...options, resolveSticker: async () => "file-id" },
      "<sticker>😀</sticker>你好喵～"
    );

    checks.expect(records).toEqual([{ messageId: 101, text: "你好喵～" }]);
    checks.expect(api.deleteMessage).toHaveBeenCalledTimes(1);
    checks.expect(api.editMessageText).not.toHaveBeenCalled();
    checks.expect(api.sendMessage).not.toHaveBeenCalled();
  }
);

checks.test(
  "占位消息不存在时，不把失败的编辑计为输出，最后新建兜底消息",
  async () => {
    const { api, options } = setup(77);
    api.editMessageText.mockImplementation(async () => {
      throw new Error("message to edit not found");
    });
    const records = await sendOutput(options, "你好喵～");

    checks.expect(records).toEqual([]);
    checks
      .expect(api.sendMessage.mock.calls)
      .toEqual([
        [-1001, "奶龙说不出话了喵～", { reply_parameters: { message_id: 42 } }],
      ]);
  }
);

checks.test("message is not modified 代表内容已存在，不补兜底", async () => {
  const { api, options } = setup(77);
  api.editMessageText.mockImplementation(async () => {
    throw new Error("message is not modified");
  });
  const records = await sendOutput(options, "你好喵～");

  checks.expect(records).toEqual([{ messageId: 77, text: "你好喵～" }]);
  checks.expect(api.sendMessage).not.toHaveBeenCalled();
});

checks.test("私聊流式消息已经发出，即使最终没有新输出也不补兜底", async () => {
  const { api, options } = setup();
  await sendOutput({ ...options, skipFirstText: true, firstMessageId: 88 }, "");

  checks.expect(api.sendMessage).not.toHaveBeenCalled();
});

checks.test(
  "正常回复保留 Telegram 富文本 Markdown，不发送错误消息",
  async () => {
    const { api, options } = setup();

    const markdown =
      "**粗体** *斜体* ~~删除线~~ ||剧透||\n> 引用\n[链接](https://example.com)";

    const records = await sendOutput(options, markdown);

    checks
      .expect(api.sendRichMessage.mock.calls)
      .toEqual([[-1001, { markdown }, {}]]);
    checks.expect(records).toEqual([{ messageId: 101, text: markdown }]);
    checks.expect(api.sendMessage).not.toHaveBeenCalled();
  }
);
