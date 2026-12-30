import {
  BMI_NORMAL,
  BONUS_TABLES,
  SCORES,
  SCORE_TABLES,
  WEIGHTS,
} from "./data";
import type { Gender, GradeGroup, ScoreTables } from "./data";

/** 单项得分。 */
export interface ItemScore {
  /** 单项得分（0~100）。 */
  score: number;
  /** 该单项计入标准分的加权得分。 */
  weighted: number;
}

export interface TestInput {
  heightCm: number | null;
  weightKg: number | null;
  vitalCapacity: number | null;
  sprint50: number | null;
  sitAndReach: number | null;
  standingJump: number | null;
  strength: number | null;
  /** 1000/800 米用时（秒）。 */
  endurance: number | null;
}

export const EMPTY_INPUT: TestInput = {
  heightCm: null,
  weightKg: null,
  vitalCapacity: null,
  sprint50: null,
  sitAndReach: null,
  standingJump: null,
  strength: null,
  endurance: null,
};

export interface GradeResult {
  total: number;
  level: string;
  /** 是否满足学校「评优评先评奖学金 ≥66.7」线。 */
  eligibleForHonor: boolean;
  /** 是否达到毕业要求的 50 分线。 */
  passGraduationLine: boolean;
  items: {
    bmi: ItemScore | null;
    vitalCapacity: ItemScore | null;
    sprint50: ItemScore | null;
    sitAndReach: ItemScore | null;
    standingJump: ItemScore | null;
    strength: ItemScore | null;
    endurance: ItemScore | null;
  };
  /** 引体向上/仰卧起坐附加分。 */
  strengthBonus: number;
  /** 1000/800 米附加分。 */
  enduranceBonus: number;
}

/** 单项分档最低为 10 分，低于表内最低档时也按 10 分计。 */
const scoreAt = (index: number): number => SCORES[index] ?? 10;

/** 高优指标（越大越好）：取成绩能达到的最低档对应的分数。 */
const lookupHigh = (table: number[], value: number): number => {
  for (let i = 0; i < table.length; i += 1) {
    const threshold = table[i];

    if (threshold !== undefined && value >= threshold) {
      return scoreAt(i);
    }
  }

  return scoreAt(table.length - 1);
};

/** 低优指标（越小越好）。 */
const lookupLow = (table: number[], value: number): number => {
  for (let i = 0; i < table.length; i += 1) {
    const threshold = table[i];

    if (threshold !== undefined && value <= threshold) {
      return scoreAt(i);
    }
  }

  return scoreAt(table.length - 1);
};

const bmiScore = (gender: Gender, bmi: number): number => {
  const { low, high } = BMI_NORMAL[gender];

  // 肥胖 ≥28.0（60 分），超重（80 分），低体重（80 分），正常区间（100 分）。
  if (bmi >= 28) {
    return 60;
  }

  if (bmi > high || bmi < low) {
    return 80;
  }

  return 100;
};

/** 力量项 / 耐力跑附加分：先达到 100 分，超出部分按加分表计，单项最多 10 分。 */
const bonusFor = (
  baseScore: number,
  over: number,
  table: [number, number][]
): number => {
  if (baseScore < 100) {
    return 0;
  }

  for (const [threshold, bonus] of table) {
    if (over >= threshold) {
      return bonus;
    }
  }

  return 0;
};

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** 等级评定：90.0 及以上优秀，80.0~89.9 良好，60.0~79.9 及格，其余不及格。 */
export const gradeLevel = (total: number): string => {
  if (total >= 90) {
    return "优秀";
  }

  if (total >= 80) {
    return "良好";
  }

  if (total >= 60) {
    return "及格";
  }

  return "不及格";
};

export const calculateGrade = (
  gender: Gender,
  group: GradeGroup,
  input: TestInput
): GradeResult => {
  const tables: ScoreTables = SCORE_TABLES[gender][group];

  const weight = (score: number, percent: number): ItemScore => ({
    score,
    weighted: round1((score * percent) / 100),
  });

  const bmi =
    input.heightCm === null || input.weightKg === null
      ? null
      : weight(
          bmiScore(gender, input.weightKg / (input.heightCm / 100) ** 2),
          WEIGHTS.bmi
        );

  const vitalCapacity =
    input.vitalCapacity === null
      ? null
      : weight(
          lookupHigh(tables.vitalCapacity, input.vitalCapacity),
          WEIGHTS.vitalCapacity
        );

  const sprint50 =
    input.sprint50 === null
      ? null
      : weight(lookupLow(tables.sprint50, input.sprint50), WEIGHTS.sprint50);

  const sitAndReach =
    input.sitAndReach === null
      ? null
      : weight(
          lookupHigh(tables.sitAndReach, input.sitAndReach),
          WEIGHTS.sitAndReach
        );

  const standingJump =
    input.standingJump === null
      ? null
      : weight(
          lookupHigh(tables.standingJump, input.standingJump),
          WEIGHTS.standingJump
        );

  const strengthValue = input.strength;

  const strength =
    strengthValue === null
      ? null
      : weight(lookupHigh(tables.strength, strengthValue), WEIGHTS.strength);

  const enduranceValue = input.endurance;

  const endurance =
    enduranceValue === null
      ? null
      : weight(lookupLow(tables.endurance, enduranceValue), WEIGHTS.endurance);

  const strengthFullMark = tables.strength[0] ?? 0;
  const enduranceFullMark = tables.endurance[0] ?? 0;

  const strengthBonus =
    strength === null
      ? 0
      : bonusFor(
          strength.score,
          (strengthValue ?? 0) - strengthFullMark,
          BONUS_TABLES[gender].strength
        );

  const enduranceBonus =
    endurance === null
      ? 0
      : bonusFor(
          endurance.score,
          enduranceFullMark - (enduranceValue ?? 0),
          BONUS_TABLES[gender].endurance
        );

  const items = {
    bmi,
    vitalCapacity,
    sprint50,
    sitAndReach,
    standingJump,
    strength,
    endurance,
  };

  const allScored = Object.values(items).every((item) => item !== null);

  const standardScore = Object.values(items).reduce(
    (sum, item) => sum + (item ? item.weighted : 0),
    0
  );

  const total = allScored
    ? round1(standardScore + strengthBonus + enduranceBonus)
    : 0;

  return {
    total,
    level: allScored ? gradeLevel(total) : "待填写",
    eligibleForHonor: allScored && total >= 66.7,
    passGraduationLine: allScored && total >= 50,
    items,
    strengthBonus,
    enduranceBonus,
  };
};

/**
 * 毕业成绩：毕业当年学年总分的 50% 与其他学年总分平均得分的 50% 之和。
 * years 依次为大一到大四的学年总分。
 */
export interface GraduationResult {
  total: number;
  level: string;
  belowFifty: boolean;
}

export const calculateGraduation = (
  years: (number | null)[]
): GraduationResult => {
  const senior = years[3] ?? 0;
  const earlier = [years[0] ?? 0, years[1] ?? 0, years[2] ?? 0];
  const earlierAvg = earlier.reduce((sum, score) => sum + score, 0) / 3;
  const total = round1(senior * 0.5 + earlierAvg * 0.5);

  return {
    total,
    level: gradeLevel(total),
    belowFifty: total < 50,
  };
};
