import {
  ArrowClockwiseIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CircleNotchIcon,
  FileImageIcon,
  FileZipIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

/**
 * 实时预览状态：off = 未激活（不显示徽标）；rendering = 正在渲染第 1 页；
 * active = 预览与输入同步；stale = 上次渲染失败，画面可能落后于输入。
 */
export type LivePreviewState = "off" | "rendering" | "active" | "stale";

const liveBadges: Record<
  Exclude<LivePreviewState, "off">,
  { icon: ReactNode; label: string }
> = {
  rendering: {
    icon: (
      <CircleNotchIcon aria-hidden="true" className="animate-spin" size={14} />
    ),
    label: "实时预览更新中…",
  },
  active: {
    icon: (
      <span aria-hidden="true" className="bg-primary size-1.5 rounded-full" />
    ),
    label: "实时预览",
  },
  stale: {
    icon: <ArrowClockwiseIcon aria-hidden="true" size={14} />,
    label: "预览待更新",
  },
};

export const HandwritingPreview = ({
  pageUrls,
  selectedPage,
  onSelectPage,
  onDownload,
  onDownloadAll,
  liveState = "off",
}: {
  pageUrls: string[];
  selectedPage: number;
  onSelectPage: (page: number) => void;
  onDownload: () => void;
  onDownloadAll: () => void | Promise<void>;
  liveState?: LivePreviewState;
}) => {
  const pageCount = pageUrls.length;
  const selectedUrl = pageUrls[selectedPage];
  const badge = liveState === "off" ? null : liveBadges[liveState];

  if (selectedUrl === undefined) {
    return (
      <div className="border-border bg-card flex min-h-96 flex-col items-center justify-center rounded-2xl border px-6 py-12 text-center">
        <span className="bg-secondary text-muted-foreground flex size-14 items-center justify-center rounded-2xl">
          <FileImageIcon size={28} weight="regular" />
        </span>
        <h2 className="mt-5 text-lg font-semibold">生成后的页面会显示在这里</h2>
        <p className="text-muted-foreground mt-2 max-w-sm text-sm leading-6">
          输入文稿后会自动预览第 1 页；生成后可逐页下载 PNG 或打包下载 ZIP。
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="手写页面预览"
      className="border-border bg-card overflow-hidden rounded-2xl border"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">预览</h2>
            {badge ? (
              <span className="text-muted-foreground inline-flex items-center gap-1.5 text-xs font-medium">
                {badge.icon}
                {badge.label}
              </span>
            ) : null}
          </div>
          <p
            aria-live="polite"
            className="text-muted-foreground mt-0.5 text-sm"
          >
            第 {selectedPage + 1} 页，共 {pageCount} 页
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button onClick={onDownloadAll} size="sm">
            <FileZipIcon aria-hidden="true" size={16} />
            下载全部
          </Button>
          <Button onClick={onDownload} size="sm" variant="outline">
            <ArrowDownIcon aria-hidden="true" size={16} />
            下载本页
          </Button>
        </div>
      </div>

      <div className="bg-muted/50 flex min-h-96 items-center justify-center p-4 sm:p-8">
        <img
          alt={`手写文稿第 ${selectedPage + 1} 页，共 ${pageCount} 页`}
          className="max-h-[70vh] w-auto max-w-full rounded-sm object-contain shadow-lg"
          src={selectedUrl}
        />
      </div>

      <nav
        aria-label="预览页面导航"
        className="flex items-center justify-between gap-4 border-t px-4 py-3 sm:px-5"
      >
        <Button
          aria-label="上一页"
          disabled={selectedPage === 0}
          onClick={() => {
            onSelectPage(Math.max(0, selectedPage - 1));
          }}
          size="sm"
          variant="secondary"
        >
          <ArrowLeftIcon aria-hidden="true" size={16} />
          上一页
        </Button>
        <div
          aria-label={`第 ${selectedPage + 1} 页，共 ${pageCount} 页`}
          className="flex gap-1.5"
        >
          {pageUrls.map((_, index) => (
            <button
              aria-current={index === selectedPage ? "page" : undefined}
              aria-label={`查看第 ${index + 1} 页`}
              className={`focus-visible:ring-ring size-2.5 rounded-full transition-colors duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:ring-2 focus-visible:outline-none ${
                index === selectedPage
                  ? "bg-primary"
                  : "bg-muted-foreground/30 hover:bg-muted-foreground/60"
              }`}
              key={index}
              onClick={() => {
                onSelectPage(index);
              }}
              type="button"
            />
          ))}
        </div>
        <Button
          aria-label="下一页"
          disabled={selectedPage >= pageCount - 1}
          onClick={() => {
            onSelectPage(Math.min(pageCount - 1, selectedPage + 1));
          }}
          size="sm"
          variant="secondary"
        >
          下一页
          <ArrowRightIcon aria-hidden="true" size={16} />
        </Button>
      </nav>
    </section>
  );
};
