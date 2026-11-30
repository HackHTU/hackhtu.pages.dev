export interface HandwritingSettings {
  width: number;
  height: number;
  topMargin: number;
  rightMargin: number;
  bottomMargin: number;
  leftMargin: number;
  fontFamily: string;
  fontSize: number;
  lineSpacing: number;
  wordSpacing: number;
  lineSpacingSigma: number;
  fontSizeSigma: number;
  wordSpacingSigma: number;
  perturbXSigma: number;
  perturbYSigma: number;
  perturbThetaSigma: number;
  inkDepthSigma: number;
  inkColor: string;
  paperColor: string;
  /** 纸张背景：空白、单线纸、作文格、河师大信头，或自定义上传图片（"custom" 需配合渲染时的 backgroundImage）。 */
  paperBackground: "blank" | "ruled" | "grid" | "letterhead" | "custom";
  strikethroughProbability: number;
  strikethroughLengthSigma: number;
  strikethroughWidth: number;
  strikethroughWidthSigma: number;
  strikethroughAngleSigma: number;
  seed?: number;
}

export interface RenderProgress {
  page: number;
  totalPages: number;
  progress: number;
  stage: "layout" | "render" | "complete";
}

export interface LayoutLine {
  text: string;
  alignment: "left" | "right";
  x: number;
  y: number;
  width: number;
  leftText?: string;
  rightText?: string;
  rightX?: number;
  rightWidth?: number;
  /**
   * 作文格模式（paperBackground === "grid"）专用：每个字形的列号（0 起，相对左边距）。
   * 整数 = 从格线开始的整格位，半整数 = 半格位。单字段行与 Array.from(text) 一一对应；
   * 双字段行依次对应 Array.from(leftText) 与 Array.from(rightText)。
   * Worker 据此把字形画在 x = leftMargin + column * lineSpacing 的格位正中。
   */
  gridColumns?: number[];
}

export interface RenderHandwritingOptions {
  /**
   * 最多渲染的页数：排版在前 N 页之后提前停止，超出部分不消耗测量与绘制时间。
   * 缺省渲染全部页面（受 MAX_PAGES 上限约束）。实时预览传 1 只渲染第 1 页。
   */
  maxPages?: number;
  /**
   * 为 true 时排版仍覆盖全部页面（结果消息携带真实总页数），但只渲染前
   * `maxPages` 页。实时预览用它显示「第 1/N 页」而不为后续页面渲染像素。
   */
  countAllPages?: boolean;
}

export interface LayoutPage {
  lines: LayoutLine[];
}

export const DEFAULT_HANDWRITING_SETTINGS: HandwritingSettings = {
  width: 1240,
  height: 1754,
  topMargin: 100,
  rightMargin: 100,
  bottomMargin: 100,
  leftMargin: 100,
  fontFamily: "青叶手写体",
  fontSize: 36,
  lineSpacing: 56,
  wordSpacing: 2,
  lineSpacingSigma: 2,
  fontSizeSigma: 1.5,
  wordSpacingSigma: 1,
  perturbXSigma: 1.2,
  perturbYSigma: 1.2,
  perturbThetaSigma: 0.025,
  inkDepthSigma: 12,
  inkColor: "#202020",
  paperColor: "#ffffff",
  paperBackground: "ruled",
  strikethroughProbability: 0,
  strikethroughLengthSigma: 3,
  strikethroughWidth: 2,
  strikethroughWidthSigma: 0.5,
  strikethroughAngleSigma: 5,
};
