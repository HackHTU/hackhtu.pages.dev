import { CopyIcon, DownloadSimpleIcon, XIcon } from "@phosphor-icons/react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

/**
 * 站点二维码弹窗：本地用 qrcode 生成（无网络请求），
 * 支持下载 PNG 和复制链接。
 */
export const QrCodeDialog = ({ onClose }: { onClose: () => void }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? "" : window.location.origin;

  useEffect(() => {
    if (canvasRef.current === null || url === "") {
      return;
    }

    void QRCode.toCanvas(canvasRef.current, url, {
      width: 260,
      margin: 2,
    });
  }, [url]);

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

  const download = () => {
    if (canvasRef.current === null) {
      return;
    }

    const link = document.createElement("a");
    link.download = "hackhtu-qr.png";
    link.href = canvasRef.current.toDataURL("image/png");
    link.click();
  };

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
              用手机相机或浏览器扫码，直接进站。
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
          <canvas
            ref={canvasRef}
            aria-label="站点二维码"
            className="bg-white"
          />
        </div>
        <p className="text-muted-foreground mt-3 text-center font-mono text-xs break-all">
          {url}
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <Button type="button" onClick={download}>
            <DownloadSimpleIcon size={18} aria-hidden="true" />
            下载 PNG
          </Button>
          <Button type="button" variant="secondary" onClick={copyLink}>
            <CopyIcon size={18} aria-hidden="true" />
            {copied ? "已复制" : "复制链接"}
          </Button>
        </div>
      </dialog>
    </div>,
    document.body
  );
};
