import {
  AndroidLogoIcon,
  CopyIcon,
  DownloadSimpleIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

/** public/ 下预生成的站点二维码（hackhtu.pages.dev），不引入运行时依赖。 */
const QR_SRC = "/qrcode.png";

/** Android 安装包（public/app.apk）。 */
const APK_SRC = "/app.apk";

/**
 * 站点二维码弹窗：展示 public/qrcode.png 静态图片，
 * 支持下载 PNG、复制链接，并提供 Android APK 安装包下载。
 */
export const QrCodeDialog = ({ onClose }: { onClose: () => void }) => {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "" : window.location.origin;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const copyLink = () => {
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopied(true);
        window.setTimeout(() => {
          setCopied(false);
        }, 2000);

        return null;
      })
      .catch(() => {
        // 剪贴板不可用时静默失败，按钮保持「复制链接」。
      });
  };

  return createPortal(
    <div
      role="presentation"
      className="bg-foreground/30 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <dialog
        open
        aria-modal="true"
        aria-labelledby="qr-code-heading"
        className="border-border bg-background relative w-full max-w-sm rounded-3xl border p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="qr-code-heading" className="text-xl font-semibold">
              扫码打开 Hack HTU
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              用手机相机或浏览器扫码，直接进站；安卓也可以直接下载 APK 安装。
            </p>
          </div>
          <button
            type="button"
            autoFocus
            aria-label="关闭二维码"
            onClick={onClose}
            className="text-muted-foreground hover:bg-muted focus-visible:ring-ring rounded-full p-2 focus-visible:ring-2 focus-visible:outline-none"
          >
            <XIcon size={18} />
          </button>
        </div>

        <div className="bg-muted mt-6 flex items-center justify-center rounded-2xl p-6">
          <img
            src={QR_SRC}
            alt="站点二维码"
            width={260}
            height={260}
            className="bg-white"
          />
        </div>
        <p className="text-muted-foreground mt-3 text-center font-mono text-xs break-all">
          {url}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button asChild>
            <a href={QR_SRC} download="hackhtu-qr.png">
              <DownloadSimpleIcon size={18} aria-hidden="true" />
              下载 PNG
            </a>
          </Button>
          <Button type="button" variant="secondary" onClick={copyLink}>
            <CopyIcon size={18} aria-hidden="true" />
            {copied ? "已复制" : "复制链接"}
          </Button>
        </div>
        <Button asChild variant="outline" className="mt-3 w-full">
          <a href={APK_SRC} download="hackhtu.apk">
            <AndroidLogoIcon size={18} aria-hidden="true" />
            下载 Android 安装包（APK）
          </a>
        </Button>
      </dialog>
    </div>,
    document.body
  );
};
