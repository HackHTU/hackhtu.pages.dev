import { captchaChallenges, createDb } from "@hackhtu/db";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Context } from "hono";

import type { Bindings } from "./env";
import { logError } from "./log";

/** 原子消费凭证；不同操作、不同客户端、过期和重放均拒绝。 */
export const verifyCaptcha = async (
  c: Context<{ Bindings: Bindings }>,
  token: string,
  action: string
): Promise<{ status: 400 | 503; error: string } | null> => {
  try {
    const [row] = await createDb(c.env.DB)
      .delete(captchaChallenges)
      .where(
        and(
          eq(captchaChallenges.id, token),
          eq(captchaChallenges.action, action),
          eq(
            captchaChallenges.clientIp,
            c.req.header("CF-Connecting-IP") ?? "local"
          ),
          isNull(captchaChallenges.answer),
          gt(captchaChallenges.expiresAt, Date.now())
        )
      )
      .returning({ id: captchaChallenges.id });

    if (row === undefined) {
      return { status: 400, error: "验证已失效，请重新输入验证码" };
    }

    return null;
  } catch (error) {
    logError("Captcha verification failed", error);

    return { status: 503, error: "验证服务暂时不可用，请稍后重试" };
  }
};
