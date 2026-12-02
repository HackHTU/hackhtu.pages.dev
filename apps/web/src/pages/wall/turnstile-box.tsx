import {
  ChatCircleDotsIcon,
  CircleNotchIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useState } from "react";
import Turnstile from "react-turnstile";

type WallAction = "wall-post" | "wall-comment";

/**
 * 树洞墙的 Turnstile：拿到 token 就回调，过期/失败回调 null。
 * 弱网下脚本和挑战可能要好几秒，这里用状态文字给出明显提示，
 * 避免用户以为「发帖按钮坏了」。
 */
export const TurnstileBox = ({
  action,
  onToken,
}: {
  action: WallAction;
  onToken: (token: string | null) => void;
}) => {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

  if (siteKey === "") {
    return (
      <p className="text-destructive text-xs">验证码未配置，暂时无法提交。</p>
    );
  }

  return (
    <div>
      <Turnstile
        sitekey={siteKey}
        action={action}
        theme="auto"
        className="min-h-[65px]"
        onLoad={() => {
          setStatus("loading");
        }}
        onVerify={(token) => {
          setStatus("ok");
          onToken(token);
        }}
        onExpire={() => {
          setStatus("loading");
          onToken(null);
        }}
        onError={() => {
          setStatus("error");
          onToken(null);
        }}
        onTimeout={() => {
          // retry 默认 auto，超时后组件会自动重试
          setStatus("loading");
          onToken(null);
        }}
      />
      {status === "loading" ? (
        <output className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
          <CircleNotchIcon
            size={14}
            className="animate-spin"
            aria-hidden="true"
          />
          人机验证加载中，网速慢时可能需要几秒…
        </output>
      ) : null}
      {status === "error" ? (
        <p
          className="text-destructive mt-2 flex items-center gap-1.5 text-xs"
          role="alert"
        >
          <WarningCircleIcon size={14} aria-hidden="true" />
          人机验证加载失败，请检查网络后重试。
        </p>
      ) : null}
      {status === "ok" ? (
        <output className="text-muted-foreground mt-2 flex items-center gap-1.5 text-xs">
          <ChatCircleDotsIcon size={14} aria-hidden="true" />
          验证通过，可以提交了。
        </output>
      ) : null}
    </div>
  );
};
