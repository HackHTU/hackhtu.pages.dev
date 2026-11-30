import type { HandwritingSettings, LayoutLine, LayoutPage } from "./types";

export type TextMeasure = (text: string) => number;

const CLOSING_PUNCTUATION = new Set(
  "，。》？；：’”】｝、！％）,.>?;:]}!%)′″℃℉」』】〕〉》”’\"'"
);

const SPACE = /[ \t]/u;

const WIDE =
  /[\u1100-\u115F\u2329\u232A\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE10-\uFE19\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]/u;

const MAX_PAGES = 12;

/** 宽字符（CJK 等）判定；排版与 Worker 的作文格绘制共用。 */
export function isWide(char: string): boolean {
  return WIDE.test(char) || (char.codePointAt(0) ?? 0) >= 0x1_f3_00;
}

function advance(
  char: string,
  settings: HandwritingSettings,
  measureText: TextMeasure
): number {
  return measureText(char) + settings.wordSpacing;
}

function splitTokens(
  text: string
): { kind: "space" | "word" | "char"; text: string; width: number }[] {
  const tokens: {
    kind: "space" | "word" | "char";
    text: string;
    width: number;
  }[] = [];

  const chars = [...text];

  for (let index = 0; index < chars.length;) {
    const char = chars[index];
    let end = index + 1;

    if (SPACE.test(char)) {
      while (end < chars.length && SPACE.test(chars[end])) {
        end += 1;
      }

      const part = chars.slice(index, end).join("");
      tokens.push({ kind: "space", text: part, width: part.length });
    } else if (isWide(char)) {
      tokens.push({ kind: "char", text: char, width: 1 });
    } else {
      while (
        end < chars.length &&
        !SPACE.test(chars[end]) &&
        !isWide(chars[end])
      ) {
        end += 1;
      }

      tokens.push({
        kind: "word",
        text: chars.slice(index, end).join(""),
        width: 0,
      });
    }

    index = end;
  }

  return tokens;
}

function wrapLine(
  text: string,
  maxWidth: number,
  settings: HandwritingSettings,
  measureText: TextMeasure
): string[] {
  if (maxWidth <= 0 || text.length === 0) {
    return [text];
  }

  const tokens = splitTokens(text).map((token) => ({
    ...token,
    width:
      token.kind === "space"
        ? [...token.text].reduce(
            (sum, char) => sum + advance(char, settings, measureText),
            0
          )
        : token.kind === "char"
          ? advance(token.text, settings, measureText)
          : [...token.text].reduce(
              (sum, char) => sum + advance(char, settings, measureText),
              0
            ),
  }));

  const lines: string[] = [];
  let current: { kind: string; text: string }[] = [];
  let currentWidth = 0;
  let currentGlyphCount = 0;
  let pendingBreak = false;

  const drift = (glyphs: number) =>
    3 * Math.sqrt(glyphs + 1) * settings.wordSpacingSigma +
    3 * settings.fontSizeSigma;

  const lineLimit = (glyphs: number) => maxWidth - drift(glyphs);

  const emit = () => {
    while (current.length > 0 && current.at(-1)?.kind === "space") {
      const trailingSpace = current.pop()!.text;
      currentWidth -= [...trailingSpace].reduce(
        (sum, char) => sum + advance(char, settings, measureText),
        0
      );
      currentGlyphCount -= trailingSpace.length;
    }

    lines.push(current.map((token) => token.text).join(""));
    current = [];
    currentWidth = 0;
    currentGlyphCount = 0;
    pendingBreak = false;
  };

  for (const token of tokens) {
    if (token.kind === "space") {
      if (
        currentWidth + token.width >
        lineLimit(currentGlyphCount + token.text.length)
      ) {
        pendingBreak = true;
      } else {
        current.push(token);
        currentWidth += token.width;
        currentGlyphCount += token.text.length;
      }

      continue;
    }

    if (pendingBreak) {
      if ([...token.text].every((char) => CLOSING_PUNCTUATION.has(char))) {
        current.push(token);
        currentWidth += token.width;
        currentGlyphCount += token.text.length;
        pendingBreak = false;
        continue;
      }

      emit();
    }

    if (
      token.kind === "word" &&
      token.width <= maxWidth - drift([...token.text].length)
    ) {
      if (
        current.length &&
        currentWidth + token.width >
          lineLimit(currentGlyphCount + [...token.text].length)
      ) {
        emit();
      }

      current.push(token);
      currentWidth += token.width;
      currentGlyphCount += [...token.text].length;
      continue;
    }

    if (
      token.kind === "word" &&
      current.length &&
      ![...token.text].every((char) => CLOSING_PUNCTUATION.has(char))
    ) {
      emit();
    }

    for (const char of [...token.text]) {
      const charWidth = advance(char, settings, measureText);

      if (
        current.length &&
        currentWidth > lineLimit(currentGlyphCount) &&
        !CLOSING_PUNCTUATION.has(char)
      ) {
        emit();
      }

      current.push({ kind: "char", text: char });
      currentWidth += charWidth;
      currentGlyphCount += 1;
    }
  }

  emit();

  return lines;
}

function normalizeText(text: string): string {
  return text.replaceAll(/\r\n?/gu, "\n");
}

/** wrapGridText 产出的一行：字形文本 + 每个字形的列号 + 行宽（格数，含半格）。 */
interface GridLayoutLine {
  text: string;
  columns: number[];
  end: number;
}

const emptyGridLine: GridLayoutLine = { text: "", columns: [], end: 0 };

/** 字形占用的格数：宽字符整格，窄字符半格。 */
const gridSlotWidth = (char: string): number => (isWide(char) ? 1 : 0.5);

/**
 * 作文格排版：把一段文本按格子容量断行，并给出每行每个字形的列号（0 起，相对左边距）。
 *
 * 确定性 advance 规则（绘图端按列号把字形画在格位正中）：
 * - 宽字符（CJK 等）占整格，列号向上取整，因此总从格线开始；
 * - 窄字符（ASCII、数字等）占半格，逐字符推进 0.5 格；
 * - 单词（连续非空白窄字符）从整格开始：起点为半格时向上取整，
 *   因此单词不会跨格线，奇数长度的半格尾巴留在格内。
 *
 * 放不下时换行（在词边界断行）；行尾空白丢弃；单词超过整页宽度时才在格线处逐字符断开。
 * `columns` 必须 ≥ 1。
 */
function wrapGridText(text: string, columns: number): GridLayoutLine[] {
  const lines: GridLayoutLine[] = [];
  let glyphs: { char: string; column: number }[] = [];
  let column = 0;

  const emit = () => {
    while (glyphs.length > 0 && SPACE.test(glyphs.at(-1)?.char ?? "")) {
      glyphs.pop();
    }

    const last = glyphs.at(-1);
    lines.push({
      text: glyphs.map((glyph) => glyph.char).join(""),
      columns: glyphs.map((glyph) => glyph.column),
      end: last === undefined ? 0 : last.column + gridSlotWidth(last.char),
    });
    glyphs = [];
    column = 0;
  };

  const array = [...text];

  for (let index = 0; index < array.length;) {
    const char = array[index];

    if (SPACE.test(char)) {
      if (column + 0.5 > columns) {
        emit();
        continue;
      }

      glyphs.push({ char, column });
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

      glyphs.push({ char, column: start });
      column = start + 1;
      index += 1;
      continue;
    }

    let wordEnd = index;

    while (
      wordEnd < array.length &&
      !SPACE.test(array[wordEnd]) &&
      !isWide(array[wordEnd])
    ) {
      wordEnd += 1;
    }

    const wordWidth = Math.ceil((wordEnd - index) / 2);
    let start = Math.ceil(column);

    if (start + wordWidth > columns && glyphs.length > 0) {
      emit();
      start = 0;
    }

    for (; index < wordEnd; index += 1) {
      if (start + 0.5 > columns) {
        emit();
        start = 0;
      }

      glyphs.push({ char: array[index], column: start });
      start += 0.5;
    }

    column = start;
  }

  emit();

  return lines;
}

export function layoutText(
  text: string,
  settings: HandwritingSettings,
  measureText: TextMeasure,
  /**
   * 最多排版的页数：排满即停止，后续内容不再消耗测量开销（实时预览只取第 1 页时用）。
   * 缺省排版全部页面，并受 MAX_PAGES 上限约束。
   */
  maxPages?: number
): LayoutPage[] {
  const normalized = normalizeText(text);
  const pageBreakPattern = /^[ \t]*-{3,}[ \t]*$/gmu;
  const hasPageBreaks = pageBreakPattern.test(normalized);

  const rawChunks = hasPageBreaks
    ? normalized.split(pageBreakPattern)
    : [normalized];

  // 单次遍历完成分块修剪与空块过滤（避免 map+filter 两趟扫描）。
  const chunks: string[] = [];

  for (const [index, chunk] of rawChunks.entries()) {
    let value = chunk;

    if (hasPageBreaks && index > 0 && value.startsWith("\n")) {
      value = value.slice(1);
    }

    if (hasPageBreaks && index < rawChunks.length - 1 && value.endsWith("\n")) {
      value = value.slice(0, -1);
    }

    if (normalized.length > 0 && (!hasPageBreaks || value.trim().length > 0)) {
      chunks.push(value);
    }
  }

  const pages: LayoutPage[] = [];
  const pageWidth = settings.width - settings.leftMargin - settings.rightMargin;
  const maxLineWidth = pageWidth - settings.fontSize;
  // 作文格模式：格子边长 = 行距（与 drawCompositionGrid 的方格一致），正文按格规划列位。
  const gridCell = settings.lineSpacing;
  const gridColumnCount = Math.floor(pageWidth / gridCell);

  if (settings.paperBackground === "grid" && gridColumnCount < 1) {
    throw new Error("页面宽度容不下一个作文格；请减小行距或边距后重试。");
  }

  const firstLineY =
    settings.topMargin + settings.lineSpacing - settings.fontSize;

  const bottom = settings.height - settings.bottomMargin - settings.fontSize;
  let y = firstLineY;
  // maxPages 截断：达到页数上限后停止排版（stopped），不再抛出多页错误。
  let stopped = false;

  const startPage = () => {
    if (stopped) {
      return;
    }

    if (maxPages !== undefined && pages.length >= maxPages) {
      stopped = true;

      return;
    }

    if (maxPages === undefined && pages.length >= MAX_PAGES) {
      throw new Error(`This text exceeds the ${MAX_PAGES}-page render limit.`);
    }

    pages.push({ lines: [] });
  };

  const beginChunk = () => {
    if (stopped) {
      return;
    }

    if (!pages.length || (pages.at(-1)?.lines.length ?? 0) > 0) {
      startPage();
    }

    if (stopped) {
      return;
    }

    y = firstLineY;
  };

  const addLine = (line: LayoutLine) => {
    if (stopped) {
      return;
    }

    if (y > bottom && (pages.at(-1)?.lines.length ?? 0) > 0) {
      startPage();

      if (stopped) {
        return;
      }
    }

    // SAFETY: beginChunk/startPage 已保证 pages 非空，此处必有当前页。
    pages.at(-1)!.lines.push({ ...line, y });
    y += settings.lineSpacing;
  };

  for (const chunk of chunks) {
    if (stopped) {
      break;
    }

    beginChunk();

    for (const raw of chunk.split("\n")) {
      if (stopped) {
        break;
      }

      const marker = /^[ \t]*>>>[ \t]?/u.exec(raw);

      if (marker) {
        const content = raw.slice(marker[0].length);

        if (settings.paperBackground === "grid") {
          // 作文格：按格断行；容得下一行时右对齐——整体左移整数格，
          // 末字形尽量贴近最右完整格线（纯 CJK 时精确贴线，奇数半格尾巴留空）。
          const planned = wrapGridText(content, gridColumnCount);
          const rightAligned = planned.length === 1;

          for (const part of planned) {
            const shift = rightAligned
              ? gridColumnCount - Math.ceil(part.end)
              : 0;

            addLine({
              text: part.text,
              alignment: rightAligned ? "right" : "left",
              x: settings.leftMargin + (part.columns[0] ?? 0) * gridCell,
              y,
              width: part.end * gridCell,
              gridColumns: part.columns.map((column) => column + shift),
            });
          }

          continue;
        }

        const width = [...content].reduce(
          (sum, char) => sum + advance(char, settings, measureText),
          0
        );

        if (width > maxLineWidth) {
          for (const part of wrapLine(
            content,
            maxLineWidth,
            settings,
            measureText
          )) {
            const partWidth = [...part].reduce(
              (sum, char) => sum + advance(char, settings, measureText),
              0
            );

            addLine({
              text: part,
              alignment: "left",
              x: settings.leftMargin,
              y,
              width: partWidth,
            });
          }
        } else {
          addLine({
            text: content,
            alignment: "right",
            x: settings.width - settings.rightMargin - width,
            y,
            width,
          });
        }

        continue;
      }

      const tabIndex = raw.indexOf("\t");

      if (tabIndex !== -1 && !raw.includes("\t", tabIndex + 1)) {
        const leftText = raw.slice(0, tabIndex);
        const rightText = raw.slice(tabIndex + 1);

        if (settings.paperBackground === "grid") {
          // 作文格：左右栏各占一半格子；右栏每行右对齐到最右完整格线，左栏从格线 0 开始。
          const halfColumns = Math.max(1, Math.floor(gridColumnCount / 2));
          const leftRows = wrapGridText(leftText, halfColumns);
          const rightRows = wrapGridText(rightText, halfColumns);
          const rowCount = Math.max(leftRows.length, rightRows.length, 1);

          for (let index = 0; index < rowCount; index += 1) {
            const left = leftRows[index] ?? emptyGridLine;
            const right = rightRows[index] ?? emptyGridLine;
            const rightShift = gridColumnCount - Math.ceil(right.end);
            addLine({
              text: `${left.text}\t${right.text}`,
              alignment: "left",
              x: settings.leftMargin,
              y,
              width: (left.end + right.end) * gridCell,
              leftText: left.text,
              rightText: right.text,
              rightX: settings.leftMargin + (right.columns[0] ?? 0) * gridCell,
              rightWidth: right.end * gridCell,
              gridColumns: [
                ...left.columns,
                ...right.columns.map((column) => column + rightShift),
              ],
            });
          }

          continue;
        }

        const columnWidth = pageWidth / 2;

        const leftLines = wrapLine(
          leftText,
          columnWidth,
          settings,
          measureText
        );

        const rightLines = wrapLine(
          rightText,
          columnWidth,
          settings,
          measureText
        );

        const rowCount = Math.max(leftLines.length, rightLines.length, 1);

        for (let index = 0; index < rowCount; index += 1) {
          const left = leftLines[index] ?? "";
          const right = rightLines[index] ?? "";

          const leftWidth = [...left].reduce(
            (sum, char) => sum + advance(char, settings, measureText),
            0
          );

          const rightWidth = [...right].reduce(
            (sum, char) => sum + advance(char, settings, measureText),
            0
          );

          addLine({
            text: `${left}\t${right}`,
            alignment: "left",
            x: settings.leftMargin,
            y,
            width: leftWidth + rightWidth,
            leftText: left,
            rightText: right,
            rightX: settings.width - settings.rightMargin - rightWidth,
            rightWidth,
          });
        }

        continue;
      }

      if (settings.paperBackground === "grid") {
        // 作文格：普通段落按格断行，每个字形落在规划好的格位上。
        for (const part of wrapGridText(raw, gridColumnCount)) {
          addLine({
            text: part.text,
            alignment: "left",
            x: settings.leftMargin,
            y,
            width: part.end * gridCell,
            gridColumns: part.columns,
          });
        }

        continue;
      }

      for (const part of wrapLine(raw, maxLineWidth, settings, measureText)) {
        const width = [...part].reduce(
          (sum, char) => sum + advance(char, settings, measureText),
          0
        );

        addLine({
          text: part,
          alignment: "left",
          x: settings.leftMargin,
          y,
          width,
        });
      }
    }
  }

  if (pages.length === 0) {
    pages.push({ lines: [] });
  }

  if (maxPages === undefined && pages.length > MAX_PAGES) {
    throw new Error(
      `This text needs ${pages.length} pages; the maximum is ${MAX_PAGES} pages per render.`
    );
  }

  return pages;
}
