import { isWide, layoutText } from "./layout";
import type { HandwritingSettings, LayoutLine, RenderProgress } from "./types";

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

const CLOSING_PUNCTUATION = new Set(
  "，。》？；：’”】｝、！％）,.>?;:]}!%)′″℃℉」』】〕〉》”’\"'"
);

// SAFETY: Worker 全局作用域在 module worker 中固定可用，字段集合即本文件的消息契约。
const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<RenderRequest>) => void) | null;
  postMessage: (message: WorkerMessage, transfer?: Transferable[]) => void;
  fonts: FontFaceSet;
  location: Location;
};

function createRandom(seed?: number): () => number {
  let state =
    seed === undefined
      ? crypto.getRandomValues(new Uint32Array(1))[0]
      : seed >>> 0;

  if (state === 0) {
    state = 0x6d_2b_79_f5;
  }

  return () => {
    state += 0x6d_2b_79_f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);

    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function gaussian(random: () => number, sigma: number): number {
  if (sigma === 0) {
    return 0;
  }

  const first = Math.max(random(), Number.EPSILON);
  const second = random();

  return (
    Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second) * sigma
  );
}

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
 * 画单个字形（含涂改替换：先写错字、墨色斜线划掉、再在旁边写正确的字）。
 * 流式排版与作文格两条绘制路径共用；随机数消耗顺序与原实现保持一致。
 * 原版 handright 行为（_core.py `_draw_strikethrough`）：斜线与文字同为墨迹
 * （内部 1-bit 掩码上都画 fill=_WHITE），渲染时与错字一起被提取为连通笔画、
 * 统一上墨色——是「一道墨线划过错字」，不是把斜线区域擦成背景。
 * 错字占一个字位（x 前进），正确字写在下一个位置；作文格受固定列位约束，
 * 错字与正确字同格（格内改字）。
 * 返回该字形（含可能出现的错字占位）在流式布局下的总推进量。
 */
function drawGlyphWithStrikethrough(
  context: OffscreenCanvasRenderingContext2D,
  char: string,
  x: number,
  y: number,
  size: number,
  settings: HandwritingSettings,
  random: () => number,
  wrongGlyphs: string[],
  keepSameSlot = false
): number {
  context.font = `${size}px ${settings.fontFamily}`;

  const advance =
    context.measureText(char).width +
    settings.wordSpacing +
    gaussian(random, settings.wordSpacingSigma);

  if (
    wrongGlyphs.length > 0 &&
    random() < settings.strikethroughProbability &&
    !/\s/u.test(char)
  ) {
    const wrongChar = wrongGlyphs[Math.floor(random() * wrongGlyphs.length)];
    context.fillText(wrongChar, x, y);

    const wrongAdvance =
      context.measureText(wrongChar).width +
      settings.wordSpacing +
      gaussian(random, settings.wordSpacingSigma);

    // 45° 墨色斜线划过错字（几何与原版一致：1/7 起步、5/7 行程），随笔画一起被扰动上墨。
    const strokeLength =
      size * Math.SQRT2 + gaussian(random, settings.strikethroughLengthSigma);

    const angle =
      Math.PI / 4 +
      (gaussian(random, settings.strikethroughAngleSigma) * Math.PI) / 180;

    context.strokeStyle = "#000";
    context.lineWidth = Math.max(
      1,
      settings.strikethroughWidth +
        gaussian(random, settings.strikethroughWidthSigma)
    );
    context.beginPath();
    context.moveTo(x + size / 7, y + size / 7);
    context.lineTo(
      x + size / 7 + (strokeLength * Math.cos(angle) * 5) / 7,
      y + size / 7 + (strokeLength * Math.sin(angle) * 5) / 7
    );
    context.stroke();
    const correctX = keepSameSlot ? x : x + wrongAdvance;
    context.fillText(char, correctX, y);

    return keepSameSlot ? advance : wrongAdvance + advance;
  }

  context.fillText(char, x, y);

  return advance;
}

function drawTextLine(
  context: OffscreenCanvasRenderingContext2D,
  line: LayoutLine,
  settings: HandwritingSettings,
  random: () => number,
  wrongGlyphs: string[]
): void {
  context.textBaseline = "top";
  context.fillStyle = "#000";

  // 作文格：字形按排版规划好的列位画在格子正中（列号由 layoutText 生成）。
  if (settings.paperBackground === "grid" && line.gridColumns !== undefined) {
    drawGridTextLine(
      context,
      line,
      line.gridColumns,
      settings,
      random,
      wrongGlyphs
    );

    return;
  }

  const drawField = (text: string, startX: number, y: number) => {
    let x = startX;

    for (const char of [...text]) {
      const size = Math.max(
        1,
        Math.round(settings.fontSize + gaussian(random, settings.fontSizeSigma))
      );

      const rowY = y + gaussian(random, settings.lineSpacingSigma);
      x += drawGlyphWithStrikethrough(
        context,
        char,
        x,
        rowY,
        size,
        settings,
        random,
        wrongGlyphs
      );
    }
  };

  if (line.leftText !== undefined && line.rightText !== undefined) {
    drawField(line.leftText, settings.leftMargin, line.y);
    drawField(
      line.rightText,
      line.rightX ?? settings.width - settings.rightMargin,
      line.y
    );
  } else {
    drawField(line.text, line.x, line.y);
  }
}

/**
 * 作文格绘制：每个字形画在规划好的格位正中。格子边长 = lineSpacing（与
 * drawCompositionGrid 的网格一致），列号 → x = leftMargin + column * cell；
 * 宽字符居中于整格，窄字符居中于半格；字号上限为格长，行抖动缩到四分之一
 * 以保持居中观感。layout 的 y 是「字底贴格线」的流式位置，在此换算为
 * 字形在格内垂直居中的位置：cellTop = y + fontSize - cell，居中再偏移 (cell - size) / 2。
 */
function drawGridTextLine(
  context: OffscreenCanvasRenderingContext2D,
  line: LayoutLine,
  columns: number[],
  settings: HandwritingSettings,
  random: () => number,
  wrongGlyphs: string[]
): void {
  const cell = settings.lineSpacing;

  const drawField = (text: string, columnOffset: number) => {
    const chars = [...text];

    for (let index = 0; index < chars.length; index += 1) {
      const column = columns[columnOffset + index];

      if (column === undefined) {
        continue;
      }

      const char = chars[index];

      const size = Math.min(
        cell,
        Math.max(
          1,
          Math.round(
            settings.fontSize + gaussian(random, settings.fontSizeSigma)
          )
        )
      );

      context.font = `${size}px ${settings.fontFamily}`;
      const slotWidth = isWide(char) ? cell : cell / 2;

      const x =
        settings.leftMargin +
        column * cell +
        (slotWidth - context.measureText(char).width) / 2;

      const y =
        line.y +
        settings.fontSize -
        cell / 2 -
        size / 2 +
        gaussian(random, settings.lineSpacingSigma) * 0.25;

      drawGlyphWithStrikethrough(
        context,
        char,
        x,
        y,
        size,
        settings,
        random,
        wrongGlyphs,
        true
      );
    }
  };

  if (line.leftText !== undefined && line.rightText !== undefined) {
    drawField(line.leftText, 0);
    drawField(line.rightText, [...line.leftText].length);
  } else {
    drawField(line.text, 0);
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
 * 否则文字会压在徽标/抬头文字上。返回把 topMargin 提升为
 * max(topMargin, 横幅底边 + 半个行距) 的设置副本；横幅下方容不下至少一行
 * （有效上边距 + lineSpacing + bottomMargin > 页高）时抛出可读错误。
 * 其余预设原样返回。分页底部仍由 height - bottomMargin 决定，不受影响。
 */
function resolveLetterheadLayoutSettings(
  settings: HandwritingSettings
): HandwritingSettings {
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

  return { ...settings, topMargin: effectiveTopMargin };
}

async function renderPage(
  lines: LayoutLine[],
  settings: HandwritingSettings,
  random: () => number,
  wrongGlyphs: string[],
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

  for (const line of lines) {
    drawTextLine(textContext, line, settings, random, wrongGlyphs);
  }

  const source = textContext.getImageData(0, 0, width, height);

  const pixels = perturb(
    source,
    settings,
    random,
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
  const { id, text, settings, backgroundImage, maxPages, countAllPages } = data;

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
    // 信头模式下使用提升后的有效上边距排版，正文从横幅下方开始；
    // 其余预设 layoutSettings === renderSettings。
    const layoutSettings = resolveLetterheadLayoutSettings(renderSettings);
    const measureCanvas = new OffscreenCanvas(1, 1);
    const measureContext = measureCanvas.getContext("2d");

    if (!measureContext) {
      throw new Error("Canvas 2D is unavailable in this browser.");
    }

    measureContext.font = `${renderSettings.fontSize}px ${renderSettings.fontFamily}`;
    // maxPages 传入时（实时预览）只渲染前 N 页；countAllPages 时排版仍覆盖
    // 全部页面以计算真实总页数（传一个足够大的上限绕过 MAX_PAGES 检查），
    // 长文稿只为计数消耗轻量排版，不为后续页面渲染像素。
    const layoutMaxPages = countAllPages ? Number.MAX_SAFE_INTEGER : maxPages;

    const pages = layoutText(
      text,
      layoutSettings,
      (value) => measureContext.measureText(value).width,
      layoutMaxPages
    );

    const totalPages = pages.length;

    const pagesToRender =
      maxPages === undefined ? pages : pages.slice(0, maxPages);

    const renderedText = pages
      .flatMap((page) =>
        page.lines.flatMap((line) =>
          line.leftText !== undefined && line.rightText !== undefined
            ? [line.leftText, line.rightText]
            : [line.text]
        )
      )
      .join("");

    const wrongGlyphs = [...renderedText].filter(
      (char) => !/\s/u.test(char) && !CLOSING_PUNCTUATION.has(char)
    );

    const random = createRandom(settings.seed);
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
      rendered.push(
        await renderPage(
          pagesToRender[index].lines,
          layoutSettings,
          random,
          wrongGlyphs,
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
