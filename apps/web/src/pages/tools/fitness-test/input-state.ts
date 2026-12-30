/** 输入框的字符串状态与解析逻辑（非组件，独立存放以满足 Fast Refresh 约束）。 */

import type { TestInput } from "./calculate";

export type InputKey =
  | "heightCm"
  | "weightKg"
  | "vitalCapacity"
  | "sprint50"
  | "sitAndReach"
  | "standingJump"
  | "strength"
  | "enduranceMin"
  | "enduranceSec";

export type RawInputs = Record<InputKey, string>;

export const EMPTY_RAW: RawInputs = {
  heightCm: "",
  weightKg: "",
  vitalCapacity: "",
  sprint50: "",
  sitAndReach: "",
  standingJump: "",
  strength: "",
  enduranceMin: "",
  enduranceSec: "",
};

export type Grade = "大一" | "大二" | "大三" | "大四";

export const GRADES: Grade[] = ["大一", "大二", "大三", "大四"];

/** 大一大二一组、大三大四一组。 */
export const groupOf = (grade: Grade): "lower" | "upper" =>
  grade === "大三" || grade === "大四" ? "upper" : "lower";

/** 解析输入框文本，空或非法返回 null。 */
export const parseNumber = (value: string): number | null => {
  const trimmed = value.trim();

  if (trimmed === "") {
    return null;
  }

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

export const buildInput = (raw: RawInputs): TestInput => {
  const min = parseNumber(raw.enduranceMin);
  const sec = parseNumber(raw.enduranceSec);

  const endurance =
    min === null && sec === null ? null : (min ?? 0) * 60 + (sec ?? 0);

  return {
    heightCm: parseNumber(raw.heightCm),
    weightKg: parseNumber(raw.weightKg),
    vitalCapacity: parseNumber(raw.vitalCapacity),
    sprint50: parseNumber(raw.sprint50),
    sitAndReach: parseNumber(raw.sitAndReach),
    standingJump: parseNumber(raw.standingJump),
    strength: parseNumber(raw.strength),
    endurance,
  };
};
