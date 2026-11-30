import {
  CheckCircleIcon,
  CircleNotchIcon,
  LockSimpleIcon,
  PauseIcon,
  PencilLineIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

import { HandwritingControls } from "./controls";
import {
  cancelHandwritingRender,
  DEFAULT_HANDWRITING_SETTINGS,
  renderHandwritingPage,
  renderHandwritingPages,
} from "./engine";
import type { HandwritingSettings } from "./engine";
import { HandwritingPreview } from "./preview";
import type { LivePreviewState } from "./preview";
import { createZipBlob } from "./zip";

const SAMPLE_TEXT = `今天整理好图书角后，窗边的光刚好落在书页上。大家把借来的书放回原处，安静的教室看起来比平时更明亮。

下周社团活动继续整理阅读区。如果你愿意帮忙，放学后可以到图书馆找我。

>>> 此致
>>> 林同学

社团负责人\t2026年11月30日
---

第二页从这里开始。你可以继续输入长文，或删掉示例写自己的内容。`;

const progressMessage = (percent: number) => {
  if (percent >= 100) {
    return "页面已生成";
  }

  if (percent >= 60) {
    return "正在绘制字迹与纸张纹理";
  }

  if (percent >= 25) {
    return "正在排版文稿";
  }

  return "正在准备页面";
};

/** 实时预览防抖：最后一次输入或设置变化后等待的毫秒数。 */
const LIVE_PREVIEW_DEBOUNCE_MS = 400;

/** 触发实时预览的输入快照：文稿、设置或背景图任一变化都需要重新渲染第 1 页。 */
interface LivePreviewInputs {
  text: string;
  settings: HandwritingSettings;
  backgroundVersion: number;
}

/** 文件名时间戳补零：YYYYMMDD-HHmm 用。模块级定义，避免在组件内重复创建。 */
const padFileNameValue = (value: number) => String(value).padStart(2, "0");

const sameLivePreviewInputs = (
  a: LivePreviewInputs,
  b: LivePreviewInputs
): boolean =>
  a.text === b.text &&
  a.backgroundVersion === b.backgroundVersion &&
  // SAFETY: settings 的键集合即 HandwritingSettings 契约，逐键比较同类型值。
  (Object.keys(a.settings) as (keyof HandwritingSettings)[]).every(
    (key) => a.settings[key] === b.settings[key]
  );

/** localStorage 键：文稿与生成设置保存在本机浏览器，不上传。 */
const STORAGE_KEY = "handwriting-session-v1";

interface StoredHandwritingSession {
  version: 1;
  text: string;
  settings: HandwritingSettings;
}

let cachedSession: { text: string; settings: HandwritingSettings } | null =
  null;

/** 读取上次会话保存的文稿与设置；损坏或缺失时回退到示例文稿与默认设置。 */
const loadStoredSession = (): {
  text: string;
  settings: HandwritingSettings;
} => {
  if (cachedSession !== null) {
    return cachedSession;
  }

  const fallback = {
    text: SAMPLE_TEXT,
    settings: DEFAULT_HANDWRITING_SETTINGS,
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);

    if (raw === null) {
      cachedSession = fallback;

      return cachedSession;
    }

    // SAFETY: JSON.parse 返回 unknown 的运行时数据，先校验再收窄为存储契约。
    const parsed = JSON.parse(raw) as Partial<StoredHandwritingSession>;

    if (
      parsed.version !== 1 ||
      typeof parsed.text !== "string" ||
      typeof parsed.settings !== "object" ||
      parsed.settings === null
    ) {
      cachedSession = fallback;

      return cachedSession;
    }

    const settings = { ...DEFAULT_HANDWRITING_SETTINGS, ...parsed.settings };

    // 背景图是会话级资源（ImageBitmap 不持久化）：恢复时若停在自定义背景，
    // 回退到单线纸，避免生成时报"未上传背景图"。
    if (settings.paperBackground === "custom") {
      settings.paperBackground = "ruled";
    }

    cachedSession = { text: parsed.text, settings };
  } catch {
    cachedSession = fallback;
  }

  return cachedSession;
};

export const HandwritingPage = () => {
  const initialSession = loadStoredSession();
  const [text, setText] = useState(initialSession.text);

  const [settings, setSettings] = useState<HandwritingSettings>(
    initialSession.settings
  );

  const [pages, setPages] = useState<Blob[]>([]);
  const [pageUrls, setPageUrls] = useState<string[]>([]);
  const [selectedPage, setSelectedPage] = useState(0);
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // 最近一次结果来源：live = 实时预览的第 1 页，manual = 手动生成的多页结果。
  const [resultSource, setResultSource] = useState<"live" | "manual" | null>(
    null
  );

  // 实时预览对应的总页数：只渲染第 1 页，但状态条显示「第 1/N 页」避免误解为内容丢失。
  const [liveTotalPages, setLiveTotalPages] = useState(1);

  const [livePreviewState, setLivePreviewState] =
    useState<LivePreviewState>("off");

  const generationId = useRef(0);
  const isGeneratingRef = useRef(false);
  // 最近一次已应用渲染（实时预览或手动生成）的输入快照；当前输入与之相同则无需重新预览。
  const lastRenderedInputsRef = useRef<LivePreviewInputs | null>(null);
  // 最新一次输入快照：进行中的渲染完成时据此丢弃过期结果。
  const latestInputsRef = useRef<LivePreviewInputs | null>(null);
  // 自定义背景图只在内存中使用，不上传。ImageBitmap 与缩略图 URL 通过 ref 持有，
  // 替换、清除或卸载时 close()/revokeObjectURL()，state 仅用于触发重新渲染。
  const backgroundImageRef = useRef<ImageBitmap | null>(null);
  const backgroundThumbUrlRef = useRef<string | null>(null);
  const backgroundDecodeToken = useRef(0);
  // 背景图版本号：位图每次替换/清除时递增，作为实时预览的输入依赖。
  const [backgroundVersion, setBackgroundVersion] = useState(0);

  const [backgroundThumbUrl, setBackgroundThumbUrl] = useState<string | null>(
    null
  );

  const [backgroundFileName, setBackgroundFileName] = useState<string | null>(
    null
  );

  const [backgroundError, setBackgroundError] = useState<string | null>(null);

  useEffect(() => {
    const urls = pages.map((page) => URL.createObjectURL(page));
    setPageUrls(urls);
    setSelectedPage(0);

    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [pages]);

  useEffect(
    () => () => {
      generationId.current += 1;
      cancelHandwritingRender();
    },
    []
  );

  useEffect(
    () => () => {
      // 卸载时释放背景图资源并取消可能仍在进行的渲染。
      backgroundDecodeToken.current += 1;
      backgroundImageRef.current?.close();
      backgroundImageRef.current = null;

      if (backgroundThumbUrlRef.current) {
        URL.revokeObjectURL(backgroundThumbUrlRef.current);
      }

      backgroundThumbUrlRef.current = null;
      cancelHandwritingRender();
    },
    []
  );

  // 实时预览：文稿或设置变化后防抖渲染第 1 页；手动生成期间暂停，结束后自动恢复。
  useEffect(() => {
    const inputs: LivePreviewInputs = { text, settings, backgroundVersion };
    latestInputsRef.current = inputs;

    const renderLivePreview = async (snapshot: LivePreviewInputs) => {
      if (isGeneratingRef.current) {
        return;
      }

      setLivePreviewState("rendering");

      try {
        const { pages: livePages, totalPages } = await renderHandwritingPage(
          snapshot.text,
          snapshot.settings,
          backgroundImageRef.current ?? undefined
        );

        // 手动生成已接管渲染通道，或输入已变化：丢弃过期结果，由调度器按最新输入重排。
        if (isGeneratingRef.current) {
          return;
        }

        const latest = latestInputsRef.current;

        if (latest === null || !sameLivePreviewInputs(latest, snapshot)) {
          setLivePreviewState("off");

          return;
        }

        lastRenderedInputsRef.current = snapshot;
        setPages(livePages);
        setLiveTotalPages(totalPages);
        setResultSource("live");
        setLivePreviewState("active");
        setError(null);
      } catch (error_) {
        // 被更新的预览或手动渲染取代（AbortError）：静默忽略。
        if (error_ instanceof Error && error_.name === "AbortError") {
          return;
        }

        if (isGeneratingRef.current) {
          return;
        }

        const latest = latestInputsRef.current;

        if (latest !== null && !sameLivePreviewInputs(latest, snapshot)) {
          setLivePreviewState("off");

          return;
        }

        setLivePreviewState("stale");
        setError(
          error_ instanceof Error
            ? `实时预览失败：${error_.message}`
            : "实时预览失败，请调整文稿或设置后重试。"
        );
      }
    };

    if (isGenerating) {
      // 手动全量渲染进行中：暂停实时预览，避免与它争抢渲染通道。
      setLivePreviewState("off");

      return;
    }

    if (!text.trim()) {
      setLivePreviewState("off");
      setPages((current) => (current.length > 0 ? [] : current));

      return;
    }

    const lastRendered = lastRenderedInputsRef.current;

    if (lastRendered !== null && sameLivePreviewInputs(lastRendered, inputs)) {
      // 输入与已应用渲染一致（例如手动生成刚完成）：无需重新预览。
      setLivePreviewState((current) =>
        current === "active" ? "active" : "off"
      );

      return;
    }

    const timer = setTimeout(() => {
      void renderLivePreview(inputs);
    }, LIVE_PREVIEW_DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [text, settings, backgroundVersion, isGenerating]);

  // 文稿与设置持久化：防抖 500ms 写入 localStorage；配额满或被禁用时静默忽略。
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const payload: StoredHandwritingSession = {
          version: 1,
          text,
          settings,
        };

        localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // 持久化是尽力而为：隐私模式或配额满时不打扰用户。
      }
    }, 500);

    return () => {
      clearTimeout(timer);
    };
  }, [text, settings]);

  /** 释放当前背景图（close + revoke），不影响 state。 */
  const releaseBackground = () => {
    backgroundImageRef.current?.close();
    backgroundImageRef.current = null;

    if (backgroundThumbUrlRef.current) {
      URL.revokeObjectURL(backgroundThumbUrlRef.current);
    }

    backgroundThumbUrlRef.current = null;
  };

  const clearBackgroundImage = () => {
    backgroundDecodeToken.current += 1;
    releaseBackground();
    cancelHandwritingRender();
    setBackgroundThumbUrl(null);
    setBackgroundFileName(null);
    setBackgroundError(null);
    setBackgroundVersion((version) => version + 1);
  };

  const handleBackgroundFileChange = async (file: File | null) => {
    if (!file) {
      clearBackgroundImage();

      return;
    }

    // 快速连续选择文件时，仅让最后一次解码结果生效。
    const token = backgroundDecodeToken.current + 1;
    backgroundDecodeToken.current = token;
    setBackgroundError(null);

    try {
      const bitmap = await createImageBitmap(file);

      if (backgroundDecodeToken.current !== token) {
        bitmap.close();

        return;
      }

      releaseBackground();
      backgroundImageRef.current = bitmap;
      const thumbUrl = URL.createObjectURL(file);
      backgroundThumbUrlRef.current = thumbUrl;
      // 背景变化后取消进行中的渲染，与既有 supersede 逻辑保持一致。
      cancelHandwritingRender();
      setBackgroundThumbUrl(thumbUrl);
      setBackgroundFileName(file.name);
      setBackgroundVersion((version) => version + 1);
    } catch {
      if (backgroundDecodeToken.current !== token) {
        return;
      }

      setBackgroundError("背景图解码失败，请换一张 PNG、JPEG 或 WebP 图片。");
    }
  };

  const updateSetting = (
    key: keyof HandwritingSettings,
    value: number | string
  ) => {
    setSettings((current) => {
      const next = { ...current, [key]: value };

      if (key === "fontSize" && typeof value === "number") {
        next.lineSpacing = Math.max(current.lineSpacing, value);
      } else if (key === "lineSpacing" && typeof value === "number") {
        next.lineSpacing = Math.max(current.fontSize, value);
      }

      return next;
    });
  };

  const generate = async () => {
    if (!text.trim() || isGenerating) {
      return;
    }

    const currentId = generationId.current + 1;
    generationId.current = currentId;
    const inputs: LivePreviewInputs = { text, settings, backgroundVersion };
    isGeneratingRef.current = true;
    setIsGenerating(true);
    setProgress(0);
    setError(null);
    setPages([]);

    try {
      const { pages: renderedPages } = await renderHandwritingPages(
        text,
        settings,
        (update: {
          page: number;
          totalPages?: number;
          percent?: number;
          progress?: number;
        }) => {
          if (generationId.current !== currentId) {
            return;
          }

          const nextProgress = update.percent ?? update.progress ?? 0;
          setProgress(Math.max(0, Math.min(100, nextProgress)));
        },
        backgroundImageRef.current ?? undefined
      );

      if (generationId.current === currentId) {
        // 成功后才认领输入快照：失败时调度器会按当前输入恢复实时预览。
        lastRenderedInputsRef.current = inputs;
        setResultSource("manual");
        setPages(renderedPages);
        setProgress(100);
      }
    } catch (error_) {
      if (generationId.current === currentId) {
        // 换背景/清背景会主动取消进行中的渲染（AbortError），静默处理即可。
        const aborted = error_ instanceof Error && error_.name === "AbortError";

        if (!aborted) {
          setError(
            error_ instanceof Error
              ? `生成失败：${error_.message}`
              : "生成失败，请调整文稿或设置后重试。"
          );
        }
      }
    }

    // 收尾不放在 finally：React Compiler 不支持带 finally 的 try 语句，
    // 成功与失败路径都会落到这里，按同一条件统一复位。
    if (generationId.current === currentId) {
      isGeneratingRef.current = false;
      setIsGenerating(false);
    }
  };

  const downloadSelectedPage = () => {
    const blob = pages[selectedPage];

    if (!blob) {
      return;
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `handwriting-page-${selectedPage + 1}.png`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadAllPages = async () => {
    if (pages.length === 0) {
      return;
    }

    // 直接使用预览同一批 Blob，不重新渲染；临时 ZIP URL 用完即回收。
    const entries = await Promise.all(
      pages.map(async (blob, index) => ({
        name: `第${index + 1}页.png`,
        data: new Uint8Array(await blob.arrayBuffer()),
      }))
    );

    const now = new Date();
    const stamp = `${now.getFullYear()}${padFileNameValue(now.getMonth() + 1)}${padFileNameValue(now.getDate())}-${padFileNameValue(now.getHours())}${padFileNameValue(now.getMinutes())}`;
    const url = URL.createObjectURL(createZipBlob(entries));
    const link = document.createElement("a");
    link.href = url;
    link.download = `手写文稿_${stamp}.zip`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // 生成按钮文案：多路判断按项目约定用 if/return，不用嵌套三元。
  const getGenerateButtonLabel = () => {
    if (isGenerating) {
      return "正在生成…";
    }

    if (resultSource === "manual") {
      return "重新生成";
    }

    return "生成手写页面";
  };

  const generateButtonLabel = getGenerateButtonLabel();

  return (
    <main className="mx-auto max-w-7xl px-4 pt-24 pb-16 sm:px-6 lg:px-8">
      <header className="max-w-3xl">
        <p className="text-muted-foreground flex items-center gap-2 text-sm font-semibold">
          <PencilLineIcon aria-hidden="true" size={18} />
          纯文本手写生成器
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          把文字写成手稿
        </h1>
        <p className="text-muted-foreground mt-4 text-base leading-7 sm:text-lg">
          在浏览器中排版并生成多页手写 PNG。文稿只在当前页面处理，不会上传。
        </p>
        <p className="text-muted-foreground mt-3 flex items-center gap-2 text-sm">
          <LockSimpleIcon aria-hidden="true" size={16} />
          仅支持纯文本输入，关闭或刷新页面后文稿不会保留。
        </p>
      </header>

      <div className="mt-8 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.82fr)]">
        <div className="space-y-6">
          <section className="border-border bg-card rounded-2xl border p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">文稿内容</h2>
                <p className="text-muted-foreground mt-1 text-sm">
                  输入或粘贴纯文本，保留段落与换行。
                </p>
              </div>
              <span className="text-muted-foreground text-sm tabular-nums">
                {text.length.toLocaleString()} 字符
              </span>
            </div>
            <label className="sr-only" htmlFor="handwriting-text">
              手写文稿纯文本
            </label>
            <Textarea
              className="mt-4 min-h-72 resize-y font-mono leading-7"
              id="handwriting-text"
              onChange={(event) => {
                setText(event.target.value);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Tab") {
                  return;
                }

                event.preventDefault();
                const textarea = event.currentTarget;
                textarea.setRangeText(
                  "\t",
                  textarea.selectionStart,
                  textarea.selectionEnd,
                  "end"
                );
                setText(textarea.value);
              }}
              placeholder="在这里输入或粘贴文稿…"
              spellCheck={false}
              value={text}
            />
            <p className="text-muted-foreground mt-3 text-xs leading-5">
              Tab
              键会在文稿中插入制表符；普通段落左对齐，标记行和分页符按整行生效。
            </p>
            <div className="bg-secondary/60 mt-4 rounded-xl p-4">
              <p className="text-sm font-semibold">排版标记</p>
              <ul className="text-muted-foreground mt-2 space-y-2.5 text-sm leading-5">
                <li>
                  <code className="text-foreground bg-background rounded px-1 font-mono">
                    &gt;&gt;&gt; 署名
                  </code>
                  ：这一行整体靠右，适合署名、日期。例如
                  <code className="bg-background rounded px-1 font-mono">
                    &gt;&gt;&gt; 林同学
                  </code>
                  。
                </li>
                <li>
                  <code className="text-foreground bg-background rounded px-1 font-mono">
                    左侧文字&lt;Tab&gt;右侧文字
                  </code>
                  ：同一行左右两端对齐（&lt;Tab&gt; 在输入框里按 Tab
                  键输入）。例如
                  <code className="bg-background rounded px-1 font-mono">
                    社团负责人&lt;Tab&gt;2026年11月30日
                  </code>
                  。
                </li>
                <li>
                  <code className="text-foreground bg-background rounded px-1 font-mono">
                    ---
                  </code>
                  ：单独成行时从这里开始新的一页。例如第一页写完后，单独输入一行
                  <code className="bg-background rounded px-1 font-mono">
                    ---
                  </code>
                  ，后面的内容会写到下一页。
                </li>
                <li>
                  普通段落不需要任何标记，自动左对齐、自动换行。例如
                  <code className="bg-background rounded px-1 font-mono">
                    今天的活动顺利结束。
                  </code>
                </li>
              </ul>
            </div>
          </section>

          <section className="border-border bg-card rounded-2xl border p-5 sm:p-6">
            <div className="mb-6">
              <h2 className="text-lg font-semibold">生成设置</h2>
              <p className="text-muted-foreground mt-1 text-sm">
                调整纸张、字体和字迹变化，再生成页面。
              </p>
            </div>
            <HandwritingControls
              backgroundError={backgroundError}
              backgroundFileName={backgroundFileName}
              backgroundThumbUrl={backgroundThumbUrl}
              onChange={updateSetting}
              onBackgroundFileChange={handleBackgroundFileChange}
              settings={settings}
            />
          </section>

          <div className="space-y-3">
            <Button
              className="w-full sm:w-auto"
              disabled={isGenerating || !text.trim()}
              onClick={() => {
                void generate();
              }}
              size="lg"
            >
              {isGenerating ? (
                <CircleNotchIcon
                  aria-hidden="true"
                  className="animate-spin"
                  size={18}
                />
              ) : (
                <PencilLineIcon aria-hidden="true" size={18} />
              )}
              {generateButtonLabel}
            </Button>
            {isGenerating ? (
              <output aria-live="polite" className="block space-y-2">
                <div className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-muted-foreground">
                    {progressMessage(progress)}
                  </span>
                  <span className="font-mono tabular-nums">
                    {Math.round(progress)}%
                  </span>
                </div>
                <progress
                  aria-label="生成进度"
                  className="bg-secondary h-2 w-full appearance-none overflow-hidden rounded-full"
                  max={100}
                  value={Math.round(progress)}
                />
                <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <PauseIcon aria-hidden="true" size={14} />
                  实时预览已暂停，生成完成后自动恢复。
                </p>
              </output>
            ) : null}
            {error ? (
              <p
                className="text-destructive border-destructive/30 bg-destructive/5 flex items-start gap-2 rounded-xl border px-4 py-3 text-sm leading-6"
                role="alert"
              >
                <WarningCircleIcon
                  aria-hidden="true"
                  className="mt-0.5 shrink-0"
                  size={18}
                />
                {error}
              </p>
            ) : null}
            {!error &&
            !isGenerating &&
            pages.length > 0 &&
            resultSource === "manual" ? (
              <output className="text-muted-foreground flex items-center gap-2 text-sm">
                <CheckCircleIcon
                  aria-hidden="true"
                  className="text-primary"
                  size={18}
                />
                已生成 {pages.length} 页。选择预览页后可逐页下载 PNG 或打包下载
                ZIP。
              </output>
            ) : null}
            {!error &&
            !isGenerating &&
            pages.length > 0 &&
            resultSource === "live" ? (
              <output className="text-muted-foreground flex items-center gap-2 text-sm">
                <CheckCircleIcon
                  aria-hidden="true"
                  className="text-primary"
                  size={18}
                />
                {liveTotalPages > pages.length
                  ? `实时预览已渲染前 ${pages.length}/${liveTotalPages} 页；点「生成手写页面」可生成全部页面并下载。`
                  : `实时预览共 ${pages.length} 页，可直接翻页；点「生成手写页面」可重新生成全部页面并下载。`}
              </output>
            ) : null}
          </div>
        </div>

        <div className="min-w-0 xl:sticky xl:top-24">
          <HandwritingPreview
            liveState={livePreviewState}
            onDownload={downloadSelectedPage}
            onDownloadAll={downloadAllPages}
            onSelectPage={setSelectedPage}
            pageUrls={pageUrls}
            selectedPage={selectedPage}
          />
        </div>
      </div>
    </main>
  );
};
