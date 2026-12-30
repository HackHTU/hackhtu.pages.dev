/**
 * 选课清单（购物车）：保存在浏览器 localStorage，不上传服务器。
 *
 * 清单是「毕业前的总规划」：按官方要求（博约总分 ≥18，经典 ≥4，
 * 核心 ≥12 且公共艺术/创新创业/健康人生各 ≥2，百花 ≥2）统计学分进度。
 */

const CART_STORAGE_KEY = "hackhtu:class-cart:v1";

export interface CartItem {
  id: number;
  name: string;
  credits: number | null;
  hours: number | null;
  category: string;
  method: string;
  college?: string | null;
  teacherName?: string | null;
}

/** 本地存储内容不可信，只有长成 CartItem 的记录才进清单。 */
const isCartItem = (value: unknown): value is CartItem => {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const id = "id" in value ? value.id : undefined;
  const name = "name" in value ? value.name : undefined;

  return typeof id === "number" && typeof name === "string";
};

export const readClassCart = (): CartItem[] => {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);

    if (raw === null) {
      return [];
    }

    const value: unknown = JSON.parse(raw);

    return Array.isArray(value) ? value.filter(isCartItem) : [];
  } catch {
    return [];
  }
};

export const writeClassCart = (items: CartItem[]): void => {
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // 隐私模式下写入会抛错，记不住就记不住，不影响选课本身。
  }
};

export type CartGroup =
  | "博约经典"
  | "博约核心"
  | "博约百花"
  | "体育"
  | "专业必修"
  | "专业选修"
  | "博约其他";

/** 数据库存量分类写法不一，按前缀归到三大方向 + 体育 + 专业课。 */
export const classifyCategory = (category: string): CartGroup => {
  if (category.startsWith("博约经典")) {
    return "博约经典";
  }

  if (category.startsWith("博约核心")) {
    return "博约核心";
  }

  if (category.startsWith("博约百花")) {
    return "博约百花";
  }

  if (category.startsWith("体育")) {
    return "体育";
  }

  if (category === "专业必修") {
    return "专业必修";
  }

  if (category === "专业选修") {
    return "专业选修";
  }

  return "博约其他";
};

/** 博约核心（社会人文）→ 社会人文；裸「博约核心」→ null。 */
export const coreModuleOf = (category: string): string | null => {
  const match = /^博约核心（(?<module>.+)）$/u.exec(category);

  return match?.groups === undefined ? null : match.groups.module;
};

/** 官方修读学分要求（2022 版培养方案）。 */
export const CART_REQUIREMENTS = {
  total: 18,
  classic: 4,
  core: 12,
  coreModules: [
    { label: "公共艺术", min: 2 },
    { label: "创新创业", min: 2 },
    { label: "健康人生", min: 2 },
  ],
  diverse: 2,
} as const;

export interface CartWarning {
  kind: "duplicate" | "term-load" | "missing-credits" | "missing-teacher";
  text: string;
}

export interface CartSummary {
  groups: Record<CartGroup, { credits: number; count: number }>;
  coreModules: { label: string; credits: number }[];
  /** 博约三大方向合计学分（不含体育）。 */
  totalCredits: number;
  warnings: CartWarning[];
}

export const summarizeCart = (items: CartItem[]): CartSummary => {
  const groups: CartSummary["groups"] = {
    博约经典: { credits: 0, count: 0 },
    博约核心: { credits: 0, count: 0 },
    博约百花: { credits: 0, count: 0 },
    体育: { credits: 0, count: 0 },
    专业必修: { credits: 0, count: 0 },
    专业选修: { credits: 0, count: 0 },
    博约其他: { credits: 0, count: 0 },
  };

  const coreModuleMap = new Map<string, number>();
  const nameCounts = new Map<string, number>();
  const noCredits: string[] = [];
  let totalCredits = 0;

  for (const item of items) {
    const group = classifyCategory(item.category);
    const credits = item.credits ?? 0;
    groups[group].count += 1;
    groups[group].credits += credits;

    // 18 学分要求只针对博约通识课；体育和专业课单独核对培养方案。
    if (group !== "体育" && group !== "专业必修" && group !== "专业选修") {
      totalCredits += credits;
    }

    const module = coreModuleOf(item.category);

    if (module !== null) {
      coreModuleMap.set(module, (coreModuleMap.get(module) ?? 0) + credits);
    }

    nameCounts.set(item.name, (nameCounts.get(item.name) ?? 0) + 1);

    if (item.credits === null || item.credits === 0) {
      noCredits.push(item.name);
    }
  }

  const warnings: CartWarning[] = [];
  const duplicated: string[] = [];

  for (const [name, count] of nameCounts.entries()) {
    if (count > 1) {
      duplicated.push(name);
    }
  }

  if (duplicated.length > 0) {
    warnings.push({
      kind: "duplicate",
      text: `同名课程只计一次学分：${duplicated.join("、")}`,
    });
  }

  const boYueCount =
    groups["博约经典"].count +
    groups["博约核心"].count +
    groups["博约百花"].count +
    groups["博约其他"].count;

  if (boYueCount > 3) {
    warnings.push({
      kind: "term-load",
      text: `共 ${boYueCount} 门博约课，学校建议每学期选 1-3 门，别一学期全报`,
    });
  }

  if (noCredits.length > 0) {
    warnings.push({
      kind: "missing-credits",
      text: `学分待补充：${noCredits.join("、")}`,
    });
  }

  return {
    groups,
    coreModules: CART_REQUIREMENTS.coreModules.map(({ label }) => ({
      label,
      credits: coreModuleMap.get(label) ?? 0,
    })),
    totalCredits,
    warnings,
  };
};

export const splitTeachers = (teacherName?: string | null): string[] =>
  teacherName === null || teacherName === undefined || teacherName.trim() === ""
    ? []
    : teacherName
        .split("、")
        .map((part) => part.trim())
        .filter((part) => part !== "");
