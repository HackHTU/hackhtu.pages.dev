/**
 * 草排（draft）——按竞品 handright 的两段式架构（_core.py `_draft`）重写的排版层：
 * 用一条种子随机流一次性消费全部排版随机（字号、行抖动、涂改决策、字距、
 * 涂改笔画参数），把每个字形的绝对坐标记录进页面对象；渲染阶段
 * （worker.ts）只按记录的坐标执行，不再消耗任何排版随机。
 *
 * 关键性质（修复涂改溢出横线的根源）：断行判断发生在绘制循环内、使用
 * 含涂改加倍的「真实 x」（竞品 `_draw_page` 逐字符断行），因此涂改把
 * 笔位推到哪里，断行就跟到哪里，字迹不会越过横线右端。实时预览与
 * 全量渲染使用同一种子 → 同一份草排，分页结果完全一致。
 */
import type { HandwritingSettings } from "./types";

export const MAX_PAGES = 12;

export const CLOSING_PUNCTUATION = new Set(
  "，。》？；：’”】｝、！％）,.>?;:]}!%)′″℃℉」』】〕〉》”’\"'"
);

const SPACE = /[ \t]/u;

const WIDE =
  /[\u1100-\u115F\u2329\u232A\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/u;

/** 宽字符（CJK 等）判定；作文格按整格/半格排布依赖它。 */
export const isWide = (char: string): boolean =>
  WIDE.test(char) || (char.codePointAt(0) ?? 0) >= 0x1_f3_00;

export function createRandom(seed?: number): () => number {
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

export function gaussian(random: () => number, sigma: number): number {
  if (sigma === 0) {
    return 0;
  }

  const first = Math.max(random(), Number.EPSILON);
  const second = random();

  return (
    Math.sqrt(-2 * Math.log(first)) * Math.cos(2 * Math.PI * second) * sigma
  );
}

/** 按指定字号测量单个字形的宽度（advance）。 */
export type TextMeasure = (char: string, size: number) => number;

/** 涂改斜线的几何参数（绘制期直接回放，不含随机）。 */
interface StrikeStroke {
  length: number;
  angle: number;
  width: number;
}

/** 草排期单个字形的全部随机决策。 */
interface GlyphPlan {
  char: string;
  size: number;
  /** 行内纵向抖动（flow 相对行 y；grid 已含 0.25 缩放、相对格内位置）。 */
  rowJitter: number;
  /** 有值 = 该字位涂改：先写错字、斜线划掉、再写正确字。 */
  wrongChar?: string;
  stroke?: StrikeStroke;
  /** flow 推进量（已含字距与抖动）；grid 不使用（列位固定步进）。 */
  advance: number;
  /** flow：错字占据的推进量（涂改加倍）；grid 同格改字不推进。 */
  wrongAdvance: number;
}

/** 草排后的字形：绝对坐标，渲染期零随机回放。 */
export interface DraftGlyph {
  char: string;
  x: number;
  y: number;
  size: number;
  /** 涂改错字（渲染时画在 x、y）。 */
  wrongChar?: string;
  /** 涂改时正确字的位置（flow = 错字之后；grid = 同格）。 */
  correctX?: number;
  stroke?: StrikeStroke;
}

export interface DraftPage {
  glyphs: DraftGlyph[];
}

/** 竞品 _draft：草排整个文稿，返回全部页面（含未被渲染的尾部页，用于真实总页数）。 */
export function draftDocument(
  text: string,
  settings: HandwritingSettings,
  measure: TextMeasure,
  rand: () => number,
  wrongPool: string[]
): DraftPage[] {
  const normalized = text.replaceAll(/\r\n?/gu, "\n");
  const grid = settings.paperBackground === "grid";
  const pageWidth = settings.width - settings.leftMargin - settings.rightMargin;
  const gridCell = settings.lineSpacing;
  const gridColumnCount = Math.floor(pageWidth / gridCell);

  if (grid && gridColumnCount < 1) {
    throw new Error("页面宽度容不下一个作文格；请减小行距或边距后重试。");
  }

  const canStrike =
    wrongPool.length > 0 && settings.strikethroughProbability > 0;

  const leftX = settings.leftMargin;
  const rightEdge = settings.width - settings.rightMargin;

  const firstLineY =
    settings.topMargin + settings.lineSpacing - settings.fontSize;

  const bottom = settings.height - settings.bottomMargin - settings.fontSize;

  /**
   * 单个字形的随机决策（竞品 _flow_layout/_get_font/_draw_strikethrough 的
   * 消费集合）。涂改标记的随机对空白字符也消耗（与竞品一致的判定顺序），
   * 错字只从非空白字符中选取。
   */
  const planGlyph = (char: string, gridSize: boolean): GlyphPlan => {
    const rawSize = Math.round(
      settings.fontSize + gaussian(rand, settings.fontSizeSigma)
    );

    const size = gridSize
      ? Math.min(gridCell, Math.max(1, rawSize))
      : Math.max(1, rawSize);

    const rowJitter = gridSize
      ? gaussian(rand, settings.lineSpacingSigma) * 0.25
      : gaussian(rand, settings.lineSpacingSigma);

    let wrongChar: string | undefined;
    let stroke: StrikeStroke | undefined;
    let wrongAdvance = 0;

    if (
      canStrike &&
      rand() < settings.strikethroughProbability &&
      !SPACE.test(char)
    ) {
      wrongChar = wrongPool[Math.floor(rand() * wrongPool.length)];
      stroke = {
        length:
          size * Math.SQRT2 + gaussian(rand, settings.strikethroughLengthSigma),
        angle:
          Math.PI / 4 +
          (gaussian(rand, settings.strikethroughAngleSigma) * Math.PI) / 180,
        width: Math.max(
          1,
          settings.strikethroughWidth +
            gaussian(rand, settings.strikethroughWidthSigma)
        ),
      };
      wrongAdvance =
        measure(wrongChar, size) +
        settings.wordSpacing +
        gaussian(rand, settings.wordSpacingSigma);
    }

    const advance =
      measure(char, size) +
      settings.wordSpacing +
      gaussian(rand, settings.wordSpacingSigma);

    return { char, size, rowJitter, wrongChar, stroke, advance, wrongAdvance };
  };

  const pages: DraftPage[] = [];
  let page: DraftPage = { glyphs: [] };
  pages.push(page);
  let y = firstLineY;
  /** 断行时挪到下一行的已规划字形（随机已消费，随字形一起重排）。 */
  const queue: GlyphPlan[] = [];

  // 空页复用（竞品 beginChunk：当前页没有内容时不另起新页）。
  const finishPage = () => {
    if (page.glyphs.length > 0) {
      page = { glyphs: [] };
      pages.push(page);
    }

    y = firstLineY;
  };

  // 竞品 addLine：y 超出下边距且当前页有内容时换页；每行推进一个行距。
  const placeFlowRow = (placed: { plan: GlyphPlan; x: number }[]) => {
    if (y > bottom && page.glyphs.length > 0) {
      finishPage();
    }

    for (const { plan, x } of placed) {
      page.glyphs.push({
        char: plan.char,
        x,
        y: y + plan.rowJitter,
        size: plan.size,
        wrongChar: plan.wrongChar,
        correctX:
          plan.wrongChar === undefined ? undefined : x + plan.wrongAdvance,
        stroke: plan.stroke,
      });
    }

    y += settings.lineSpacing;
  };

  /**
   * 流式一行（竞品 _draw_page 内层循环）：逐字形规划并按「真实 x + 本字形
   * 总宽（含涂改加倍）」判断断行。闭标点在行尾悬挂；英文单词整体挪到
   * 下一行（已消费随机随字形进入 queue，不重复消耗）。
   */
  const draftFlowLine = (
    content: string,
    walkLeftX: number,
    walkRightEdge: number
  ): {
    placed: { plan: GlyphPlan; x: number }[];
    rest: string;
    penEnd: number;
  } => {
    const chars = [...content];
    const placed: { plan: GlyphPlan; x: number }[] = [];
    let x = walkLeftX;
    /** 当前英文单词在 placed 的起始下标；-1 = 不在单词中。 */
    let wordStart = -1;
    let index = 0;

    while (index < chars.length) {
      const char = chars[index];
      const plan = queue.shift() ?? planGlyph(char, false);
      const totalWidth = plan.advance + plan.wrongAdvance;
      const fits = x + totalWidth <= walkRightEdge;

      if (!fits && placed.length > 0) {
        if (
          CLOSING_PUNCTUATION.has(char) &&
          x + totalWidth <= walkRightEdge + settings.fontSize
        ) {
          // 闭标点悬挂：最多伸出边界一个字号（涂改加倍时按加倍后的总宽计）。
        } else if (wordStart > 0) {
          // 单词整体挪到下一行。
          const moved = placed.splice(wordStart);
          queue.unshift(...moved.map((item) => item.plan));
          index -= moved.length;
          break;
        } else {
          queue.unshift(plan);
          break;
        }
      }

      if (SPACE.test(char) || isWide(char) || CLOSING_PUNCTUATION.has(char)) {
        wordStart = -1;
      } else if (wordStart < 0) {
        wordStart = placed.length;
      }

      placed.push({ plan, x });
      x += totalWidth;
      index += 1;
    }

    // 行尾空白丢弃（随机已消费，仅不放置）。
    while (placed.length > 0 && SPACE.test(placed.at(-1)!.plan.char)) {
      placed.pop();
    }

    const last = placed.at(-1);

    const penEnd =
      last === undefined
        ? walkLeftX
        : last.x + last.plan.advance + last.plan.wrongAdvance;

    return { placed, rest: chars.slice(index).join(""), penEnd };
  };

  /** 连续走完一段内容，产出全部视觉行。 */
  const draftFlowRows = (
    content: string,
    walkLeftX: number,
    walkRightEdge: number
  ): { placed: { plan: GlyphPlan; x: number }[]; penEnd: number }[] => {
    const rows: { placed: { plan: GlyphPlan; x: number }[]; penEnd: number }[] =
      [];

    let rest = content;

    while (rest.length > 0) {
      const {
        placed,
        penEnd,
        rest: nextRest,
      } = draftFlowLine(rest, walkLeftX, walkRightEdge);

      rows.push({ placed, penEnd });
      rest = nextRest;
    }

    return rows;
  };

  /** 作文格一行（竞品 _grid_layout 语义）：列位固定步进，涂改同格改字。 */
  const placeGridRow = (
    placed: { plan: GlyphPlan; column: number }[],
    shift: number
  ) => {
    if (y > bottom && page.glyphs.length > 0) {
      finishPage();
    }

    for (const { plan, column } of placed) {
      const slotWidth = (isWide(plan.char) ? 1 : 0.5) * gridCell;

      const x =
        leftX +
        (column + shift) * gridCell +
        (slotWidth - measure(plan.char, plan.size)) / 2;

      page.glyphs.push({
        char: plan.char,
        x,
        y:
          y + settings.fontSize - gridCell / 2 - plan.size / 2 + plan.rowJitter,
        size: plan.size,
        wrongChar: plan.wrongChar,
        // 作文格受固定列位约束：错字与正确字同格（格内改字）。
        correctX: plan.wrongChar === undefined ? undefined : x,
        stroke: plan.stroke,
      });
    }

    y += settings.lineSpacing;
  };

  /**
   * 作文格逐行走排（竞品 _grid_layout + 现版 wrapGridText 规则）：宽字符占
   * 整格从格线开始，窄字符占半格，单词从整格开始不跨格线；放不下时换行。
   */
  const draftGridRows = (
    content: string,
    columns: number
  ): {
    rows: { placed: { plan: GlyphPlan; column: number }[]; end: number }[];
  } => {
    const rows: {
      placed: { plan: GlyphPlan; column: number }[];
      end: number;
    }[] = [];

    let placed: { plan: GlyphPlan; column: number }[] = [];
    let column = 0;

    const emit = () => {
      while (placed.length > 0 && SPACE.test(placed.at(-1)!.plan.char)) {
        placed.pop();
      }

      const last = placed.at(-1);
      rows.push({
        placed,
        end:
          last === undefined
            ? 0
            : last.column + (isWide(last.plan.char) ? 1 : 0.5),
      });
      placed = [];
      column = 0;
    };

    const chars = [...content];

    for (let index = 0; index < chars.length;) {
      const char = chars[index];

      if (SPACE.test(char)) {
        if (column + 0.5 > columns) {
          emit();
          continue;
        }

        placed.push({ plan: planGlyph(char, true), column });
        column += 0.5;
        index += 1;
        continue;
      }

      if (isWide(char)) {
        const start = Math.ceil(column);

        if (start + 1 > columns) {
          emit();
          continue;
        }

        placed.push({ plan: planGlyph(char, true), column: start });
        column = start + 1;
        index += 1;
        continue;
      }

      let wordEnd = index;

      while (
        wordEnd < chars.length &&
        !SPACE.test(chars[wordEnd]) &&
        !isWide(chars[wordEnd])
      ) {
        wordEnd += 1;
      }

      const wordWidth = Math.ceil((wordEnd - index) / 2);
      let start = Math.ceil(column);

      if (start + wordWidth > columns && placed.length > 0) {
        emit();
        start = 0;
      }

      for (; index < wordEnd; index += 1) {
        if (start + 0.5 > columns) {
          emit();
          start = 0;
        }

        placed.push({ plan: planGlyph(chars[index], true), column: start });
        start += 0.5;
      }

      column = start;
    }

    emit();

    return { rows };
  };

  for (const raw of normalized.split("\n")) {
    // 单独一行的 --- 分页（与现版 --- 语义一致）。
    if (/^[ \t]*-{3,}[ \t]*$/u.test(raw)) {
      finishPage();
      continue;
    }

    if (grid) {
      const marker = /^[ \t]*>>>[ \t]?/u.exec(raw);

      if (marker) {
        // 作文格 >>>：容得下一行时右对齐（整体平移整数格）。
        const content = raw.slice(marker[0].length);
        const { rows } = draftGridRows(content, gridColumnCount);
        const rightAligned = rows.length === 1;

        for (const row of rows) {
          placeGridRow(
            row.placed,
            rightAligned ? gridColumnCount - Math.ceil(row.end) : 0
          );
        }

        continue;
      }

      const tabIndex = raw.indexOf("\t");

      if (tabIndex !== -1 && !raw.includes("\t", tabIndex + 1)) {
        // 作文格 Tab：左右栏各占一半格子；右栏右对齐到最右完整格线。
        const halfColumns = Math.max(1, Math.floor(gridColumnCount / 2));

        const leftRows = draftGridRows(
          raw.slice(0, tabIndex),
          halfColumns
        ).rows;

        const rightRows = draftGridRows(
          raw.slice(tabIndex + 1),
          halfColumns
        ).rows;

        const rowCount = Math.max(leftRows.length, rightRows.length, 1);

        const emptyPlaced: { plan: GlyphPlan; column: number }[] = [];
        const emptyRow = { placed: emptyPlaced, end: 0 };

        for (let index = 0; index < rowCount; index += 1) {
          const left = leftRows[index] ?? emptyRow;
          const right = rightRows[index] ?? emptyRow;
          const rightShift = gridColumnCount - Math.ceil(right.end);

          placeGridRow(
            [
              ...left.placed,
              ...right.placed.map((item) => ({
                plan: item.plan,
                column: item.column + rightShift,
              })),
            ],
            0
          );
        }

        continue;
      }

      for (const row of draftGridRows(raw, gridColumnCount).rows) {
        placeGridRow(row.placed, 0);
      }

      continue;
    }

    const marker = /^[ \t]*>>>[ \t]?/u.exec(raw);

    if (marker) {
      // >>>：单行时右对齐（笔尾贴右边界），超宽折行后全部左对齐。
      const content = raw.slice(marker[0].length);

      if (content.length === 0) {
        placeFlowRow([]);
        continue;
      }

      let rest = content;

      let singleLine:
        | { placed: { plan: GlyphPlan; x: number }[]; penEnd: number }
        | undefined;

      while (rest.length > 0) {
        const {
          placed,
          penEnd,
          rest: nextRest,
        } = draftFlowLine(rest, leftX, rightEdge);

        rest = nextRest;

        if (singleLine === undefined) {
          if (rest.length === 0) {
            singleLine = { placed, penEnd };
          } else {
            placeFlowRow(placed);
          }
        } else {
          placeFlowRow(placed);
        }
      }

      if (singleLine !== undefined) {
        const shift = rightEdge - singleLine.penEnd;
        placeFlowRow(
          singleLine.placed.map((item) => ({
            plan: item.plan,
            x: item.x + shift,
          }))
        );
      }

      continue;
    }

    const tabIndex = raw.indexOf("\t");

    if (tabIndex !== -1 && !raw.includes("\t", tabIndex + 1)) {
      // Tab 分栏：左栏从左边距起排；右栏每行右对齐到页右边界。
      const columnWidth = pageWidth / 2;

      const leftRows = draftFlowRows(
        raw.slice(0, tabIndex),
        leftX,
        leftX + columnWidth
      );

      const rightRows = draftFlowRows(
        raw.slice(tabIndex + 1),
        rightEdge - columnWidth,
        rightEdge
      );

      const rowCount = Math.max(leftRows.length, rightRows.length, 1);

      for (let index = 0; index < rowCount; index += 1) {
        const left = leftRows[index];
        const right = rightRows[index];
        const placed: { plan: GlyphPlan; x: number }[] = [];

        if (left !== undefined) {
          placed.push(...left.placed);
        }

        if (right !== undefined) {
          const shift = rightEdge - right.penEnd;
          placed.push(
            ...right.placed.map((item) => ({
              plan: item.plan,
              x: item.x + shift,
            }))
          );
        }

        placeFlowRow(placed);
      }

      continue;
    }

    // 普通段落：逐行走排直到内容耗尽（空行也占一行）。
    let rest = raw;

    do {
      const { placed, rest: nextRest } = draftFlowLine(rest, leftX, rightEdge);
      placeFlowRow(placed);
      rest = nextRest;
    } while (rest.length > 0);
  }

  return pages;
}
