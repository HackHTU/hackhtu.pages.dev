import type {
  HandwritingSettings,
  RenderHandwritingOptions,
  RenderProgress,
} from "./types";

export type {
  HandwritingSettings,
  RenderHandwritingOptions,
  RenderProgress,
  LayoutLine,
  LayoutPage,
} from "./types";

export { DEFAULT_HANDWRITING_SETTINGS } from "./types";

export { layoutText } from "./layout";

interface WorkerProgressMessage {
  id: number;
  type: "progress";
  progress: RenderProgress;
}

interface WorkerResultMessage {
  id: number;
  type: "result";
  pages: ArrayBuffer[];
  totalPages: number;
}

interface WorkerErrorMessage {
  id: number;
  type: "error";
  error: string;
}

type WorkerMessage =
  | WorkerProgressMessage
  | WorkerResultMessage
  | WorkerErrorMessage;

let activeWorker: Worker | undefined;
let activePromise: Promise<{ pages: Blob[]; totalPages: number }> | undefined;
let cancelActive: ((message: string) => void) | undefined;
let nextRequestId = 1;

/**
 * Transferring an ImageBitmap via postMessage detaches it, which would break
 * subsequent renders that reuse the caller's bitmap. Clone the bitmap instead
 * (structuredClone, or a canvas round-trip when unavailable) and transfer only
 * the clone. A detached/closed bitmap reports zero dimensions and is rejected
 * here instead of producing a broken render.
 */
function cloneBackgroundImage(bitmap: ImageBitmap): ImageBitmap {
  if (bitmap.width < 1 || bitmap.height < 1) {
    throw new Error("背景图已被释放，无法再次使用；请重新选择背景图。");
  }

  try {
    return structuredClone(bitmap);
  } catch {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("Canvas 2D is unavailable in this browser.");
    }

    context.drawImage(bitmap, 0, 0);

    return canvas.transferToImageBitmap();
  }
}

/**
 * Renders `text` into one PNG blob per page.
 *
 * `backgroundImage` is only used when `settings.paperBackground === "custom"`:
 * the Worker draws it aspect-ratio-preserving, cover-cropped over the full page
 * (page dimensions from `settings`), composites the perturbed text on top, and
 * skips both the paper-color fill and the ruled/grid overlays. The presets
 * "blank" / "ruled" / "grid" are rendered entirely from `settings` and need no
 * bitmap.
 *
 * Transfer contract: `postMessage` transfer detaches an ImageBitmap, so this
 * function never transfers the caller's bitmap. Each call clones the bitmap
 * (`structuredClone`, falling back to an OffscreenCanvas round-trip) and
 * transfers only the clone, so the same bitmap may safely back multiple
 * renders. The caller keeps ownership and must `close()` the bitmap when it
 * is replaced, cleared, or the component unmounts.
 *
 * `options.maxPages` caps how many pages are laid out and rendered (the live
 * preview passes 1 to render only the first page); omit it to render every
 * page. Starting a new render supersedes the in-flight one, which rejects
 * with an AbortError.
 */
export async function renderHandwritingPages(
  text: string,
  settings: HandwritingSettings,
  onProgress?: (progress: RenderProgress) => void,
  backgroundImage?: ImageBitmap,
  options?: RenderHandwritingOptions
): Promise<{ pages: Blob[]; totalPages: number }> {
  cancelActive?.("Handwriting render was superseded by a newer request.");
  const id = nextRequestId++;

  const promise = new Promise<{ pages: Blob[]; totalPages: number }>(
    (resolve, reject) => {
      const worker = new Worker(new URL("worker.ts", import.meta.url), {
        type: "module",
      });

      activeWorker = worker;
      let settled = false;

      const finish = () => {
        worker.terminate();
        settled = true;

        if (activeWorker === worker) {
          activeWorker = undefined;
          activePromise = undefined;
          cancelActive = undefined;
        }
      };

      cancelActive = (message) => {
        if (settled) {
          return;
        }

        void activePromise?.catch(() => {});
        finish();
        const error = new Error(message);
        error.name = "AbortError";
        reject(error);
      };

      worker.onmessage = ({ data }: MessageEvent<WorkerMessage>) => {
        if (data.id !== id) {
          return;
        }

        if (data.type === "progress") {
          try {
            onProgress?.(data.progress);
          } catch (error) {
            finish();
            reject(error instanceof Error ? error : new Error(String(error)));
          }

          return;
        }

        finish();

        if (data.type === "error") {
          reject(new Error(data.error));

          return;
        }

        resolve({
          pages: data.pages.map(
            (page) => new Blob([page], { type: "image/png" })
          ),
          totalPages: data.totalPages,
        });
      };

      worker.onerror = (event) => {
        finish();
        reject(
          new Error(
            event.message || "Handwriting rendering failed in the worker."
          )
        );
      };

      worker.onmessageerror = () => {
        finish();
        reject(
          new Error("The handwriting worker returned an unreadable message.")
        );
      };

      try {
        const backgroundClone =
          backgroundImage === undefined
            ? undefined
            : cloneBackgroundImage(backgroundImage);

        worker.postMessage(
          {
            id,
            text,
            settings,
            backgroundImage: backgroundClone,
            maxPages: options?.maxPages,
            countAllPages: options?.countAllPages,
          },
          backgroundClone ? [backgroundClone] : []
        );
      } catch (error) {
        finish();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    }
  );

  activePromise = promise;

  return await promise;
}

export function cancelHandwritingRender(): void {
  cancelActive?.("Handwriting render was cancelled.");
}

/**
 * 渲染第 1 页（单页），供实时预览使用：排版在第 1 页之后提前停止，长文稿也只为
 * 第 1 页消耗测量与绘制时间。复用 renderHandwritingPages 的取消机制——新的渲染
 * （下一次预览或手动生成）会取代进行中的渲染，并以 AbortError 拒绝旧的 promise。
 */
/**
 * 实时预览渲染：只渲染前 `maxPages` 页像素（默认 4，页数少时整篇可直接翻页），
 * 排版仍覆盖全部页面以返回真实总页数。`maxPages` 传 1 时等价旧行为。
 */
export async function renderHandwritingPage(
  text: string,
  settings: HandwritingSettings,
  backgroundImage?: ImageBitmap,
  maxPages = 4
): Promise<{ pages: Blob[]; totalPages: number }> {
  return await renderHandwritingPages(
    text,
    settings,
    undefined,
    backgroundImage,
    {
      maxPages,
      countAllPages: true,
    }
  ).then((result) => {
    if (result.pages.length === 0) {
      throw new Error("渲染结果为空，请重试。");
    }

    return { pages: result.pages, totalPages: result.totalPages };
  });
}
