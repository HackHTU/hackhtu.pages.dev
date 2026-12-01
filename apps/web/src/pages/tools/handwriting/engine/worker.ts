import {
  createRandom,
  CLOSING_PUNCTUATION,
  draftDocument,
  gaussian,
  MAX_PAGES,
} from "./draft";
import type { DraftGlyph } from "./draft";
import type { HandwritingSettings, RenderProgress } from "./types";

interface RenderRequest {
  id: number;
  text: string;
  settings: HandwritingSettings;
  backgroundImage?: ImageBitmap;
  maxPages?: number;
  countAllPages?: boolean;
}

type WorkerMessage =
  | { id: number; type: "progress"; progress: RenderProgress }
  | { id: number; type: "result"; pages: ArrayBuffer[]; totalPages: number }
  | { id: number; type: "error"; error: string };

// SAFETY: Worker 全局作用域在 module worker 中固定可用，字段集合即本文件的消息契约。
const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<RenderRequest>) => void) | null;
  postMessage: (message: WorkerMessage, transfer?: Transferable[]) => void;
  fonts: FontFaceSet;
  location: Location;
};

// 随站点打包的竞品手写字体（仅限站点所有者确认的个人非商业用途）。
// 工具字体名 → /fonts/competitors/ 下的文件；不含 Hindi_Type.ttf（不适用于中文）。
const COMPETITOR_FONT_URLS: Record<string, string> = {
  青叶手写体: "/fonts/competitors/青叶手写体.ttf",
  云烟体: "/fonts/competitors/云烟体.ttf",
  华阳手写体: "/fonts/competitors/华阳手写体.ttf",
  李国夫手写体: "/fonts/competitors/李国夫手写体.ttf",
  神韵英子楷书: "/fonts/competitors/神韵英子楷书.ttf",
};

/** 本 Worker 内已注册的 FontFace，按字体名记录，保证只保留当前选中的字体。 */
const loadedFontFaces = new Map<string, FontFace>();

async function prepareFont(
  settings: HandwritingSettings
): Promise<HandwritingSettings> {
  const fontUrl = COMPETITOR_FONT_URLS[settings.fontFamily];

  // 非打包字体（如系统 serif）无需 FontFace 加载。
  if (fontUrl === undefined) {
    return settings;
  }

  let face: FontFace | undefined;

  try {
    if (!workerScope.fonts || typeof FontFace === "undefined") {
      throw new Error("Worker font loading is unavailable.");
    }

    // 只保留当前选中的字体：先移除此前注册过的其他字体。
    for (const [family, loadedFace] of [...loadedFontFaces]) {
      if (family !== settings.fontFamily) {
        workerScope.fonts.delete(loadedFace);
        loadedFontFaces.delete(family);
      }
    }

    const existing = loadedFontFaces.get(settings.fontFamily);

    if (existing) {
      await existing.load();

      return settings;
    }

    face = new FontFace(
      settings.fontFamily,
      `url(${new URL(fontUrl, workerScope.location.origin).href})`
    );
    workerScope.fonts.add(face);
    await face.load();
    loadedFontFaces.set(settings.fontFamily, face);

    return settings;
  } catch (error) {
    if (face) {
      workerScope.fonts.delete(face);
    }

    console.warn(
      `Unable to load ${fontUrl}; falling back to a system handwriting font.`,
      error
    );

    return { ...settings, fontFamily: "KaiTi, STKaiti, cursive" };
  }
}

function colorChannels(color: string): [number, number, number] {
  const contextCanvas = new OffscreenCanvas(1, 1);
  const context = contextCanvas.getContext("2d");

  if (!context) {
    throw new Error("Canvas 2D is unavailable in this browser.");
  }

  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const pixel = context.getImageData(0, 0, 1, 1).data;

  return [pixel[0], pixel[1], pixel[2]];
}

/**
 * 按草排坐标渲染一页的字迹层（竞品 _Renderer：零随机回放）。
 * 涂改字形：先写错字、墨色斜线划掉（_draw_strikethrough 的几何，参数已在
 * 草排期确定），再写正确字。斜线与文字同为墨迹，渲染时一起被提取为连通
 * 笔画、统一上墨色——是「一道墨线划过错字」，不是把斜线区域擦成背景。
 */
function drawDraftGlyphs(
  context: OffscreenCanvasRenderingContext2D,
  glyphs: DraftGlyph[],
  settings: HandwritingSettings
): void {
  context.textBaseline = "top";
  context.fillStyle = "#000";

  for (const glyph of glyphs) {
    context.font = `${glyph.size}px ${settings.fontFamily}`;

    if (glyph.wrongChar === undefined) {
      context.fillText(glyph.char, glyph.x, glyph.y);
    } else {
      context.fillText(glyph.wrongChar, glyph.x, glyph.y);

      if (glyph.stroke !== undefined) {
        context.strokeStyle = "#000";
        context.lineWidth = glyph.stroke.width;
        context.beginPath();
        context.moveTo(glyph.x + glyph.size / 7, glyph.y + glyph.size / 7);
        context.lineTo(
          glyph.x +
            glyph.size / 7 +
            (glyph.stroke.length * Math.cos(glyph.stroke.angle) * 5) / 7,
          glyph.y +
            glyph.size / 7 +
            (glyph.stroke.length * Math.sin(glyph.stroke.angle) * 5) / 7
        );
        context.stroke();
      }

      context.fillText(glyph.char, glyph.correctX ?? glyph.x, glyph.y);
    }
  }
}

/**
 * Perturbs the connected ink regions of the text layer. When `keepTextOnly` is
 * true (custom background mode), pixels without text stay fully transparent so
 * the stroke layer can be composited over the uploaded background image; the
 * `paper` color is ignored. Otherwise empty pixels are filled with `paper`.
 */
function perturb(
  source: ImageData,
  settings: HandwritingSettings,
  random: () => number,
  ink: [number, number, number],
  paper: [number, number, number],
  keepTextOnly = false
): ImageData {
  const { width, height, data } = source;
  const output = new ImageData(width, height);
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  const outputData = output.data;

  for (let start = 0; start < width * height; start += 1) {
    if (visited[start] || data[start * 4 + 3] < 32) {
      continue;
    }

    let head = 0;
    let tail = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;
    visited[start] = 1;
    queue[tail++] = start;

    const enqueue = (neighbor: number) => {
      if (visited[neighbor] || data[neighbor * 4 + 3] < 32) {
        return;
      }

      visited[neighbor] = 1;
      queue[tail++] = neighbor;
    };

    while (head < tail) {
      const index = queue[head++];
      const x = index % width;
      const y = Math.floor(index / width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);

      if (y > 0) {
        enqueue(index - width);
      }

      if (y + 1 < height) {
        enqueue(index + width);
      }

      if (x > 0) {
        enqueue(index - 1);
      }

      if (x + 1 < width) {
        enqueue(index + 1);
      }
    }

    const inkShift = gaussian(random, settings.inkDepthSigma);

    const componentInk: [number, number, number] = [
      Math.max(0, Math.min(255, Math.round(ink[0] + inkShift))),
      Math.max(0, Math.min(255, Math.round(ink[1] + inkShift))),
      Math.max(0, Math.min(255, Math.round(ink[2] + inkShift))),
    ];

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;
    const dx = gaussian(random, settings.perturbXSigma);
    const dy = gaussian(random, settings.perturbYSigma);
    const theta = gaussian(random, settings.perturbThetaSigma);
    const cosine = Math.cos(theta);
    const sine = Math.sin(theta);

    for (let point = 0; point < tail; point += 1) {
      const index = queue[point];
      const x = index % width;
      const y = Math.floor(index / width);

      const rotatedX = Math.round(
        (x - centerX) * cosine + (y - centerY) * sine + centerX + dx
      );

      const rotatedY = Math.round(
        (y - centerY) * cosine - (x - centerX) * sine + centerY + dy
      );

      if (
        rotatedX < 0 ||
        rotatedX >= width ||
        rotatedY < 0 ||
        rotatedY >= height
      ) {
        continue;
      }

      const outputOffset = (rotatedY * width + rotatedX) * 4;
      [
        outputData[outputOffset],
        outputData[outputOffset + 1],
        outputData[outputOffset + 2],
      ] = componentInk;
      outputData[outputOffset + 3] = data[index * 4 + 3];
    }
  }

  if (!keepTextOnly) {
    for (let index = 0; index < width * height; index += 1) {
      const offset = index * 4;

      if (outputData[offset + 3] === 0) {
        [outputData[offset], outputData[offset + 1], outputData[offset + 2]] =
          paper;
        outputData[offset + 3] = 255;
      }
    }
  }

  return output;
}

/** 河师大信头背景：仅在选择该预设时才在 Worker 内 fetch + 解码（懒加载，本地静态资源）。 */
const HTU_LETTERHEAD_URL = "/backgrounds/htu-letterhead.jpeg";
let letterheadBitmapCache: ImageBitmap | undefined;

async function loadLetterheadImage(): Promise<ImageBitmap> {
  if (letterheadBitmapCache) {
    return letterheadBitmapCache;
  }

  const response = await fetch(
    new URL(HTU_LETTERHEAD_URL, workerScope.location.origin)
  );

  if (!response.ok) {
    throw new Error("无法加载河师大信头背景图；请稍后重试或改选其他纸张背景。");
  }

  const bitmap = await createImageBitmap(await response.blob());
  letterheadBitmapCache = bitmap;

  return bitmap;
}

/**
 * Draws the uploaded image scaled to cover the full page, preserving aspect
 * ratio (cover crop: overflow is clipped symmetrically).
 */
function drawBackgroundCover(
  context: OffscreenCanvasRenderingContext2D,
  background: ImageBitmap,
  settings: HandwritingSettings
): void {
  const scale = Math.max(
    settings.width / background.width,
    settings.height / background.height
  );

  const drawWidth = background.width * scale;
  const drawHeight = background.height * scale;
  context.drawImage(
    background,
    (settings.width - drawWidth) / 2,
    (settings.height - drawHeight) / 2,
    drawWidth,
    drawHeight
  );
}

/**
 * 单线纸：横线间距与文本行网格对齐（行底恰好落在 topMargin + k * lineSpacing 上）。
 * `minLineY` 之下才画线（信头模式下传信头底边，横线从其下方最近的网格线开始）。
 * `ruleX` 提供时（信头模式）横线左右边界对齐信头图自带的分隔线，而不是页边距；
 * 信头模式下线条样式自动匹配信头分隔线（近黑、随页宽等比的粗细），
 * 避免信头黑线与浅蓝细线混用；普通单线纸保持浅蓝细线。
 */
function drawRuledLines(
  context: OffscreenCanvasRenderingContext2D,
  settings: HandwritingSettings,
  minLineY = 0,
  ruleX?: { x0: number; x1: number }
): void {
  const isLetterhead = minLineY > 0;
  context.strokeStyle = isLetterhead
    ? "rgba(17, 17, 17, 0.85)"
    : "rgba(90, 140, 190, 0.18)";
  context.lineWidth = isLetterhead ? Math.max(1.5, settings.width / 620) : 1;
  const x0 = ruleX?.x0 ?? settings.leftMargin;
  const x1 = ruleX?.x1 ?? settings.width - settings.rightMargin;

  const firstRow = Math.max(
    1,
    Math.ceil((minLineY - settings.topMargin) / settings.lineSpacing)
  );

  for (
    let y = settings.topMargin + firstRow * settings.lineSpacing;
    y < settings.height - settings.bottomMargin;
    y += settings.lineSpacing
  ) {
    context.beginPath();
    context.moveTo(x0, y);
    context.lineTo(x1, y);
    context.stroke();
  }
}

/** 作文格：以 lineSpacing 为边长的方格，行列均与文本网格对齐，浅色墨线。 */
function drawCompositionGrid(
  context: OffscreenCanvasRenderingContext2D,
  settings: HandwritingSettings
): void {
  context.strokeStyle = "rgba(90, 140, 190, 0.18)";
  context.lineWidth = 1;
  const cell = settings.lineSpacing;
  const right = settings.width - settings.rightMargin;
  const bottom = settings.height - settings.bottomMargin;

  for (let y = settings.topMargin + cell; y < bottom; y += cell) {
    context.beginPath();
    context.moveTo(settings.leftMargin, y);
    context.lineTo(right, y);
    context.stroke();
  }

  for (let x = settings.leftMargin + cell; x < right; x += cell) {
    context.beginPath();
    context.moveTo(x, settings.topMargin);
    context.lineTo(x, bottom);
    context.stroke();
  }
}

/**
 * 检测信头图自带的分隔线（底部区域最长的暗色水平 run），返回页面比例坐标。
 * 横线用它对齐信头线的左右边界；检测不到时返回 undefined（横线退回页边距）。
 * 结果与信头位图一起缓存，同一会话只扫描一次。
 */
let letterheadRuleCache: { x0: number; x1: number } | undefined;

async function detectLetterheadRule(
  bitmap: ImageBitmap
): Promise<{ x0: number; x1: number } | undefined> {
  if (letterheadRuleCache) {
    return letterheadRuleCache;
  }

  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const context = canvas.getContext("2d", { willReadFrequently: true });

  if (!context) {
    return undefined;
  }

  context.drawImage(bitmap, 0, 0);
  const scanTop = Math.floor(bitmap.height * 0.7);
  const scanHeight = bitmap.height - scanTop;
  const image = context.getImageData(0, scanTop, bitmap.width, scanHeight).data;
  let best: { length: number; x0: number; x1: number } | undefined;

  for (let y = 0; y < scanHeight; y += 1) {
    let runStart = -1;

    for (let x = 0; x <= bitmap.width; x += 1) {
      const dark = x < bitmap.width && image[(y * bitmap.width + x) * 4] < 128;

      if (dark && runStart < 0) {
        runStart = x;
      }

      if (!dark && runStart >= 0) {
        if (best === undefined || x - runStart > best.length) {
          best = { length: x - runStart, x0: runStart, x1: x };
        }

        runStart = -1;
      }
    }
  }

  letterheadRuleCache =
    best === undefined
      ? undefined
      : { x0: best.x0 / bitmap.width, x1: best.x1 / bitmap.width };

  return letterheadRuleCache;
}

/**
 * 信头模式：横幅等比只画在页面顶部（618/2480），正文排版必须从横幅下方开始，
 * 否则文字会压在徽标/抬头文字上；同时加载信头图并自动检测其分隔线，把排版
 * 左右边距对齐分隔线边界——横线就画在分隔线两端，正文与横线同宽才不会
 * 伸出线条。返回调整后的设置副本；横幅下方容不下至少一行（有效上边距 +
 * lineSpacing + bottomMargin > 页高）时抛出可读错误。检测不到分隔线时
 * 左右边距保持页边距。其余预设原样返回。分页底部仍由 height - bottomMargin 决定。
 */
async function resolveLetterheadLayoutSettings(
  settings: HandwritingSettings
): Promise<HandwritingSettings> {
  if (settings.paperBackground !== "letterhead") {
    return settings;
  }

  const bannerHeight = Math.round((settings.width * 618) / 2480);

  const effectiveTopMargin = Math.max(
    settings.topMargin,
    bannerHeight + Math.round(settings.lineSpacing / 2)
  );

  if (
    effectiveTopMargin + settings.lineSpacing + settings.bottomMargin >
    settings.height
  ) {
    throw new Error(
      "页面高度不足以在河师大信头下方容纳正文；请减小下边距或行距后重试。"
    );
  }

  let { leftMargin } = settings;
  let { rightMargin } = settings;

  try {
    const bitmap = await loadLetterheadImage();
    const rule = await detectLetterheadRule(bitmap);

    if (rule !== undefined) {
      // 横线左右边界（页面坐标）即正文左右边界；取 max 兜底横线比页边距更宽的情况。
      leftMargin = Math.max(leftMargin, rule.x0 * settings.width);
      rightMargin = Math.max(
        rightMargin,
        settings.width - rule.x1 * settings.width
      );
    }
  } catch {
    // 信头图加载/检测失败时保持页边距，渲染阶段会再次尝试加载并给出可读错误。
  }

  return {
    ...settings,
    topMargin: effectiveTopMargin,
    leftMargin,
    rightMargin,
  };
}

async function renderPage(
  glyphs: DraftGlyph[],
  settings: HandwritingSettings,
  pageRandom: () => number,
  background?: ImageBitmap
): Promise<ArrayBuffer> {
  const { width, height } = settings;
  const isCustomBackground = settings.paperBackground === "custom";
  const isLetterhead = settings.paperBackground === "letterhead";

  // 文字画在独立透明画布上，扰动后可整体叠加到任意背景层之上，不碰背景像素。
  // custom/letterhead 模式下扰动输出保留透明空像素（keepTextOnly），由下方合成。
  const textCanvas = new OffscreenCanvas(width, height);
  const textContext = textCanvas.getContext("2d", { willReadFrequently: true });

  if (!textContext) {
    throw new Error("Canvas 2D is unavailable in this browser.");
  }

  drawDraftGlyphs(textContext, glyphs, settings);

  const source = textContext.getImageData(0, 0, width, height);

  // 扰动随机流独立于排版（竞品 _Renderer：seed + page.num），每页独立播种。
  const pixels = perturb(
    source,
    settings,
    pageRandom,
    colorChannels(settings.inkColor),
    colorChannels(settings.paperColor),
    isCustomBackground || isLetterhead
  );

  const resultCanvas = new OffscreenCanvas(width, height);
  const resultContext = resultCanvas.getContext("2d");

  if (!resultContext) {
    throw new Error("Canvas 2D is unavailable in this browser.");
  }

  if (isCustomBackground) {
    // 顶部已校验 custom 必带 backgroundImage；此处兜底防御。
    if (!background) {
      throw new Error(
        "已选择自定义背景图，但未提供图片；请上传背景图或改选其他纸张背景。"
      );
    }

    // 背景图按页面尺寸等比 cover 裁切铺满，字迹以 source-over 叠加其上；
    // 不做纸张颜色填充，也不叠加横线/作文格。
    drawBackgroundCover(resultContext, background, settings);
  } else if (isLetterhead) {
    // 纸色打底 → 信头只画在页面顶部（宽 = 页宽，高等比，不拉伸整页）。
    // 正文排版已由 resolveLetterheadLayoutSettings 用有效上边距下移到横幅下方，
    // 字迹以 source-over 叠加在信头之上；横线画在行底网格上（settings.topMargin
    // 已是有效上边距），且从 minLineY（信头底边）下方开始，不会与首行或横幅重叠。
    const letterhead = await loadLetterheadImage();
    // 横线左右边界对齐信头图自带的分隔线（自动检测，检测不到时退回页边距）。
    const ruleX = await detectLetterheadRule(letterhead);

    const ruleOnPage =
      ruleX === undefined
        ? undefined
        : { x0: ruleX.x0 * width, x1: ruleX.x1 * width };

    const letterheadHeight = Math.round(
      (settings.width * letterhead.height) / letterhead.width
    );

    resultContext.fillStyle = settings.paperColor;
    resultContext.fillRect(0, 0, width, height);
    resultContext.drawImage(letterhead, 0, 0, settings.width, letterheadHeight);
    const strokeCanvas = new OffscreenCanvas(width, height);
    const strokeContext = strokeCanvas.getContext("2d");

    if (!strokeContext) {
      throw new Error("Canvas 2D is unavailable in this browser.");
    }

    strokeContext.putImageData(pixels, 0, 0);
    resultContext.drawImage(strokeCanvas, 0, 0);
    drawRuledLines(resultContext, settings, letterheadHeight, ruleOnPage);

    return await (
      await resultCanvas.convertToBlob({ type: "image/png" })
    ).arrayBuffer();
  } else {
    // 空白/单线纸/作文格：扰动输出的空像素已填纸张颜色，横线或格子最后叠加。
    resultContext.putImageData(pixels, 0, 0);

    if (settings.paperBackground === "ruled") {
      drawRuledLines(resultContext, settings);
    } else if (settings.paperBackground === "grid") {
      drawCompositionGrid(resultContext, settings);
    }

    return await (
      await resultCanvas.convertToBlob({ type: "image/png" })
    ).arrayBuffer();
  }

  // keepTextOnly 模式：把带透明的字迹层 source-over 叠加到背景之上。
  const strokeCanvas = new OffscreenCanvas(width, height);
  const strokeContext = strokeCanvas.getContext("2d");

  if (!strokeContext) {
    throw new Error("Canvas 2D is unavailable in this browser.");
  }

  strokeContext.putImageData(pixels, 0, 0);
  resultContext.drawImage(strokeCanvas, 0, 0);

  return await (
    await resultCanvas.convertToBlob({ type: "image/png" })
  ).arrayBuffer();
}

workerScope.onmessage = async ({ data }: MessageEvent<RenderRequest>) => {
  const { id, text, settings, backgroundImage, maxPages } = data;

  try {
    if (
      settings.paperBackground === "custom" &&
      backgroundImage === undefined
    ) {
      throw new Error(
        "已选择自定义背景图，但未上传图片；请选择图片或改选其他纸张背景。"
      );
    }

    if (
      !Number.isInteger(settings.width) ||
      !Number.isInteger(settings.height) ||
      settings.width < 1 ||
      settings.height < 1 ||
      settings.width * settings.height > 8_000_000
    ) {
      throw new Error(
        "Page dimensions must be positive integers and no larger than 8 megapixels."
      );
    }

    if (
      !Number.isFinite(settings.fontSize) ||
      settings.fontSize <= 0 ||
      !Number.isFinite(settings.lineSpacing) ||
      settings.lineSpacing <= 0 ||
      settings.lineSpacing < settings.fontSize
    ) {
      throw new Error(
        "Font size and line spacing must be positive, with line spacing at least as large as the font size."
      );
    }

    if (
      settings.leftMargin + settings.rightMargin + settings.fontSize >
        settings.width ||
      settings.topMargin + settings.bottomMargin + settings.lineSpacing >
        settings.height
    ) {
      throw new Error(
        "Margins leave too little room for handwriting on the page."
      );
    }

    workerScope.postMessage({
      id,
      type: "progress",
      progress: { page: 0, totalPages: 0, progress: 5, stage: "layout" },
    });
    const renderSettings = await prepareFont(settings);

    // 信头模式：有效上边距下移到横幅下方、左右边距对齐信头分隔线（正文与
    // 横线同宽）；其余预设 layoutSettings === renderSettings。
    const layoutSettings =
      await resolveLetterheadLayoutSettings(renderSettings);

    const measureCanvas = new OffscreenCanvas(1, 1);
    const measureContext = measureCanvas.getContext("2d");

    if (!measureContext) {
      throw new Error("Canvas 2D is unavailable in this browser.");
    }

    const measure = (char: string, size: number) => {
      measureContext.font = `${size}px ${layoutSettings.fontFamily}`;

      return measureContext.measureText(char).width;
    };

    // 涂改错字池：全文的非空白、非闭标点字符（竞品从全文取错字）。
    // 用全文而不是已排内容，保证实时预览与全量渲染产出同一份草排。
    const wrongPool = [...text].filter(
      (char) => !/\s/u.test(char) && !CLOSING_PUNCTUATION.has(char)
    );

    // 草排（竞品 _draft）：一次性消费全部排版随机，断行用含涂改加倍的
    // 真实 x；随机流独立于渲染扰动（竞品 _Renderer 用 seed + page.num）。
    const draftSeed =
      layoutSettings.seed === undefined
        ? undefined
        : (layoutSettings.seed ^ 0x68_e3_1e_9c) >>> 0;

    const draftPages = draftDocument(
      text,
      layoutSettings,
      measure,
      createRandom(draftSeed),
      wrongPool
    );

    const totalPages = draftPages.length;

    if (maxPages === undefined && totalPages > MAX_PAGES) {
      throw new Error(
        `This text needs ${totalPages} pages; the maximum is ${MAX_PAGES} pages per render.`
      );
    }

    const pagesToRender =
      maxPages === undefined ? draftPages : draftPages.slice(0, maxPages);

    const rendered: ArrayBuffer[] = [];

    for (let index = 0; index < pagesToRender.length; index += 1) {
      workerScope.postMessage({
        id,
        type: "progress",
        progress: {
          page: index + 1,
          totalPages: pagesToRender.length,
          progress: 10 + Math.round((index / pagesToRender.length) * 85),
          stage: "render",
        },
      });

      const pageRandom = createRandom(
        layoutSettings.seed === undefined
          ? undefined
          : layoutSettings.seed + index
      );

      rendered.push(
        await renderPage(
          draftPages[index].glyphs,
          layoutSettings,
          pageRandom,
          backgroundImage
        )
      );
    }

    workerScope.postMessage({
      id,
      type: "progress",
      progress: {
        page: pagesToRender.length,
        totalPages: pagesToRender.length,
        progress: 100,
        stage: "complete",
      },
    });
    workerScope.postMessage(
      { id, type: "result", pages: rendered, totalPages },
      rendered
    );
  } catch (error) {
    workerScope.postMessage({
      id,
      type: "error",
      error: error instanceof Error ? error.message : String(error),
    });
  }
};
