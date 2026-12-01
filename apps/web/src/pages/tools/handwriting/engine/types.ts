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

export interface RenderHandwritingOptions {
  /**
   * 最多渲染的页数：草排覆盖全部页面以计算真实总页数，但只渲染前
   * `maxPages` 页（实时预览传 4，可翻页；传 1 只渲染第 1 页）。缺省渲染
   * 全部页面（受 MAX_PAGES 上限约束）。
   */
  maxPages?: number;
  /**
   * 兼容旧签名的旗标：草排始终覆盖全部页面，此字段不再影响行为。
   */
  countAllPages?: boolean;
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
