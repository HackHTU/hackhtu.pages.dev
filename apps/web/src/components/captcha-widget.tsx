import type { CaptchaAction } from "@hackhtu/contracts";
import { useEffect, useId, useRef, useState } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const challengeSchema = z.object({
  id: z.string(),
  image: z.string(),
  expiresAt: z.number(),
});

const proofSchema = z.object({ token: z.string(), expiresAt: z.number() });
const errorSchema = z.object({ error: z.string() });

interface CaptchaProps {
  action: CaptchaAction;
  onToken: (token: string | null) => void;
}

interface CaptchaState {
  challenge: z.infer<typeof challengeSchema> | null;
  answer: string;
  status: "loading" | "ready" | "checking" | "verified" | "error";
  error: string;
  expiresAt: number | null;
}

/** 网络超时和非 JSON 错误统一转成可重试的提示。 */
const requestCaptcha = async <T,>(
  url: string,
  schema: z.ZodType<T>,
  signal: AbortSignal,
  body?: { id: string; action: CaptchaAction; answer: string }
): Promise<T> => {
  const response = await fetch(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
  });

  const data: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const parsed = errorSchema.safeParse(data);
    throw new Error(
      parsed.success ? parsed.data.error : "验证服务暂不可用，请重试"
    );
  }

  const parsed = schema.safeParse(data);

  if (!parsed.success) {
    throw new Error("验证服务返回异常，请重试");
  }

  return parsed.data;
};

const errorMessage = (cause: unknown, aborted: boolean): string => {
  if (aborted) {
    return "验证码请求超时，请重新获取";
  }

  if (cause instanceof TypeError) {
    return "验证码请求失败，请检查网络后重试";
  }

  return cause instanceof Error ? cause.message : "验证失败，请重新获取";
};

const CaptchaContent = ({
  action,
  onToken,
  onRefresh,
}: CaptchaProps & { onRefresh: () => void }) => {
  const inputId = useId();
  const callback = useRef(onToken);
  const controller = useRef<AbortController | null>(null);

  const [state, setState] = useState<CaptchaState>({
    challenge: null,
    answer: "",
    status: "loading",
    error: "",
    expiresAt: null,
  });

  useEffect(() => {
    callback.current = onToken;
  }, [onToken]);

  // oxlint-disable-next-line react-doctor/no-fetch-in-effect -- 一次性挑战不共享缓存；effect 自管取消请求和超时。
  useEffect(() => {
    callback.current(null);
    const abort = new AbortController();
    controller.current = abort;

    const timeout = window.setTimeout(() => {
      abort.abort();
    }, 12_000);

    const load = async () => {
      try {
        const challenge = await requestCaptcha(
          `/api/captcha?action=${encodeURIComponent(action)}`,
          challengeSchema,
          abort.signal
        );

        if (!abort.signal.aborted) {
          setState({
            challenge,
            answer: "",
            status: "ready",
            error: "",
            expiresAt: challenge.expiresAt,
          });
        }
      } catch (error) {
        if (controller.current === abort) {
          setState((current) => ({
            ...current,
            status: "error",
            error: errorMessage(error, abort.signal.aborted),
          }));
        }
      }

      window.clearTimeout(timeout);
    };

    void load();

    return () => {
      controller.current = null;
      abort.abort();
      window.clearTimeout(timeout);
    };
  }, [action]);

  useEffect(() => {
    const timeout =
      state.expiresAt === null
        ? undefined
        : window.setTimeout(
            () => {
              callback.current(null);
              setState((current) => ({
                ...current,
                status: "error",
                error: "验证码已过期，请重新获取",
              }));
            },
            Math.max(0, state.expiresAt - Date.now())
          );

    return () => {
      window.clearTimeout(timeout);
    };
  }, [state.expiresAt]);

  const verify = async () => {
    const abort = controller.current;

    if (
      state.challenge === null ||
      state.status !== "ready" ||
      !/^\d{5}$/u.test(state.answer) ||
      abort === null
    ) {
      return;
    }

    setState((current) => ({ ...current, status: "checking", error: "" }));

    const timeout = window.setTimeout(() => {
      abort.abort();
    }, 12_000);

    try {
      const proof = await requestCaptcha(
        "/api/captcha/verify",
        proofSchema,
        abort.signal,
        {
          id: state.challenge.id,
          action,
          answer: state.answer,
        }
      );

      if (!abort.signal.aborted) {
        setState((current) => ({
          ...current,
          status: "verified",
          expiresAt: proof.expiresAt,
        }));
        callback.current(proof.token);
      }
    } catch (error) {
      if (controller.current === abort) {
        callback.current(null);
        setState((current) => ({
          ...current,
          status: "error",
          error: errorMessage(error, abort.signal.aborted),
        }));
      }
    }

    window.clearTimeout(timeout);
  };

  const refresh = () => {
    callback.current(null);
    onRefresh();
  };

  if (state.status === "verified") {
    return (
      <div className="flex items-center gap-2">
        <output className="text-primary text-sm">验证通过，可以提交了。</output>
        <Button type="button" variant="ghost" size="sm" onClick={refresh}>
          重新验证
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {state.challenge === null ? (
          <output className="text-muted-foreground text-sm">
            {state.status === "loading"
              ? "正在加载验证码…"
              : "请重新获取验证码"}
          </output>
        ) : (
          <img
            src={state.challenge.image}
            alt="5 位数字验证码"
            width={200}
            height={64}
            className="rounded-md border"
          />
        )}
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={state.status === "loading" || state.status === "checking"}
          onClick={refresh}
        >
          {state.status === "error" ? "重新获取" : "换一张"}
        </Button>
      </div>
      <Label htmlFor={inputId}>输入图片中的 5 位数字</Label>
      <div className="flex gap-2">
        <Input
          id={inputId}
          value={state.answer}
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          disabled={state.status !== "ready"}
          aria-describedby={state.error === "" ? undefined : `${inputId}-error`}
          onChange={(event) => {
            const answer = event.target.value.replaceAll(/\D/gu, "");
            setState((current) => ({ ...current, answer }));
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void verify();
            }
          }}
        />
        <Button
          className="shrink-0 whitespace-nowrap"
          type="button"
          disabled={state.status !== "ready" || state.answer.length !== 5}
          onClick={() => {
            void verify();
          }}
        >
          {state.status === "checking" ? "验证中…" : "验证"}
        </Button>
      </div>
      {state.error === "" ? null : (
        <p
          id={`${inputId}-error`}
          className="text-destructive text-sm"
          role="alert"
        >
          {state.error}
        </p>
      )}
    </div>
  );
};

export const CaptchaWidget = (props: CaptchaProps) => {
  const [revision, setRevision] = useState(0);

  return (
    <CaptchaContent
      key={`${props.action}:${revision}`}
      {...props}
      onRefresh={() => {
        setRevision((value) => value + 1);
      }}
    />
  );
};
