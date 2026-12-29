import { captchaAnswerSchema, captchaQuerySchema } from "@hackhtu/contracts";
import { captchaChallenges, createDb } from "@hackhtu/db";
import { zValidator } from "@hono/zod-validator";
import { and, eq, gt, lt } from "drizzle-orm";
import { Hono } from "hono";

import { createCaptchaImage } from "../captcha-image";
import type { Bindings } from "../env";
import { hitWriteLimit } from "../rate-limit";

const TTL_MS = 5 * 60 * 1000;

export const captchaRoutes = new Hono<{ Bindings: Bindings }>()
  .use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");

    // oxlint-disable-next-line typescript/no-confusing-void-expression
    return await next();
  })
  .get("/", zValidator("query", captchaQuerySchema), async (c) => {
    if (await hitWriteLimit(c, "captcha-issue", 30)) {
      return c.json({ error: "验证码刷新太频繁，请稍后再试" }, 429);
    }

    const db = createDb(c.env.DB);
    const now = Date.now();
    await db
      .delete(captchaChallenges)
      .where(lt(captchaChallenges.expiresAt, now));
    const id = crypto.randomUUID();
    const { answer, image } = createCaptchaImage();
    await db.insert(captchaChallenges).values({
      id,
      action: c.req.valid("query").action,
      clientIp: c.req.header("CF-Connecting-IP") ?? "local",
      answer,
      expiresAt: now + TTL_MS,
    });

    return c.json({ id, image, expiresAt: now + TTL_MS });
  })
  .post("/verify", zValidator("json", captchaAnswerSchema), async (c) => {
    if (await hitWriteLimit(c, "captcha-verify", 30)) {
      return c.json({ error: "验证太频繁，请稍后再试" }, 429);
    }

    const { id, action, answer } = c.req.valid("json");
    const clientIp = c.req.header("CF-Connecting-IP") ?? "local";
    const db = createDb(c.env.DB);

    // 先删除再比对答案：每张图只有一次作答机会，并发请求也只能成功一次。
    const [challenge] = await db
      .delete(captchaChallenges)
      .where(
        and(
          eq(captchaChallenges.id, id),
          eq(captchaChallenges.action, action),
          eq(captchaChallenges.clientIp, clientIp),
          gt(captchaChallenges.expiresAt, Date.now())
        )
      )
      .returning({ answer: captchaChallenges.answer });

    if (challenge?.answer !== answer) {
      return c.json({ error: "验证码错误或已过期，请换一张重试" }, 400);
    }

    const token = crypto.randomUUID();
    const expiresAt = Date.now() + TTL_MS;
    await db.insert(captchaChallenges).values({
      id: token,
      action,
      clientIp,
      answer: null,
      expiresAt,
    });

    return c.json({ token, expiresAt });
  });
