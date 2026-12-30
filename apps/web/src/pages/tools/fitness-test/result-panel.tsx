import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";

import type { GradeResult, ItemScore } from "./calculate";
import type { Gender, GradeGroup, ScoreTables } from "./data";
import { SCORE_TABLES } from "./data";
import type { RawInputs } from "./input-state";

const levelVariant = (
  level: string
): ComponentProps<typeof Badge>["variant"] => {
  switch (level) {
    case "优秀": {
      return "default";
    }

    case "不及格": {
      return "destructive";
    }

    default: {
      return "secondary";
    }
  }
};

const Row = ({
  name,
  value,
  score,
  weighted,
  fullMarkHint,
}: {
  name: string;
  value: string;
  score: string;
  weighted: string;
  fullMarkHint?: string;
}) => (
  <div className="border-border/60 flex items-center gap-3 border-b py-2.5 last:border-b-0">
    <div className="w-36 shrink-0">
      <p className="text-sm font-semibold">{name}</p>
      {fullMarkHint === undefined ? null : (
        <p className="text-muted-foreground text-xs">{fullMarkHint}</p>
      )}
    </div>
    <p className="text-muted-foreground w-24 shrink-0 text-sm tabular-nums">
      {value}
    </p>
    <p className="ml-auto text-sm tabular-nums">
      <span className="font-semibold">{score}</span> 分
    </p>
    <p className="text-muted-foreground w-20 shrink-0 text-right text-sm tabular-nums">
      ×{weighted}
    </p>
  </div>
);

const formatSeconds = (seconds: number): string => {
  const min = Math.floor(seconds / 60);
  const rest = seconds - min * 60;
  const restText = rest === 0 ? "00" : String(rest);

  return `${min}′${restText}″`;
};

const scoreCell = (item: ItemScore | null): string =>
  item === null ? "—" : String(item.score);

const weightedCell = (item: ItemScore | null): string =>
  item === null ? "—" : String(item.weighted);

export const ResultPanel = ({
  gender,
  group,
  raw,
  result,
  enduranceSeconds,
}: {
  gender: Gender;
  group: GradeGroup;
  raw: RawInputs;
  result: GradeResult;
  enduranceSeconds: number | null;
}) => {
  const tables: ScoreTables = SCORE_TABLES[gender][group];
  const complete = result.level !== "待填写";
  const missing = !complete;
  const honorBlocked = complete && !result.eligibleForHonor;

  const bmiValue =
    raw.heightCm === "" || raw.weightKg === ""
      ? null
      : (Number(raw.weightKg) / (Number(raw.heightCm) / 100) ** 2).toFixed(1);

  const rows = [
    {
      name: "体重指数 BMI",
      value: bmiValue ?? "—",
      item: result.items.bmi,
      hint: "正常区间 100 分，权重 15%",
    },
    {
      name: "肺活量",
      value: raw.vitalCapacity === "" ? "—" : `${raw.vitalCapacity} ml`,
      item: result.items.vitalCapacity,
      hint: `满分线 ${tables.vitalCapacity[0]} ml，权重 15%`,
    },
    {
      name: "50 米跑",
      value: raw.sprint50 === "" ? "—" : `${raw.sprint50}″`,
      item: result.items.sprint50,
      hint: `满分线 ${tables.sprint50[0]}″，权重 20%`,
    },
    {
      name: "坐位体前屈",
      value: raw.sitAndReach === "" ? "—" : `${raw.sitAndReach} cm`,
      item: result.items.sitAndReach,
      hint: `满分线 ${tables.sitAndReach[0]} cm，权重 10%`,
    },
    {
      name: "立定跳远",
      value: raw.standingJump === "" ? "—" : `${raw.standingJump} cm`,
      item: result.items.standingJump,
      hint: `满分线 ${tables.standingJump[0]} cm，权重 10%`,
    },
    {
      name: gender === "male" ? "引体向上" : "一分钟仰卧起坐",
      value: raw.strength === "" ? "—" : `${raw.strength} 次`,
      item: result.items.strength,
      hint: `满分线 ${tables.strength[0]} 次，权重 10%，超线可加分`,
    },
    {
      name: gender === "male" ? "1000 米跑" : "800 米跑",
      value: enduranceSeconds === null ? "—" : formatSeconds(enduranceSeconds),
      item: result.items.endurance,
      hint: `满分线 ${formatSeconds(tables.endurance[0])}，权重 20%，快于满分线可加分`,
    },
  ];

  return (
    <section className="bg-card border-border space-y-6 rounded-2xl border p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-muted-foreground text-sm font-semibold">
            学年总分（满分 120）
          </p>
          <p className="mt-1 flex items-baseline gap-2">
            <span className="text-5xl font-semibold tabular-nums">
              {complete ? result.total.toFixed(1) : "—"}
            </span>
            <span className="text-muted-foreground text-sm">分</span>
          </p>
        </div>
        <div className="text-right">
          <Badge variant={levelVariant(result.level)}>{result.level}</Badge>
          <p className="text-muted-foreground mt-2 text-xs">
            附加分：力量项 {result.strengthBonus} 分 · 耐力跑{" "}
            {result.enduranceBonus} 分
          </p>
        </div>
      </div>

      {complete && result.eligibleForHonor ? (
        <p className="text-sm leading-6">
          达到 66.7 分，按学校规定可参加评优、评先和评定奖学金。
        </p>
      ) : null}
      {honorBlocked ? (
        <p className="text-destructive text-sm leading-6">
          未达到 66.7 分，暂不能参加评优、评先和评定奖学金。
        </p>
      ) : null}
      {missing ? (
        <p className="text-muted-foreground text-sm">
          填写全部测试项目后即可计算总分、等级与评优资格。
        </p>
      ) : null}

      <div>
        {rows.map((row) => (
          <Row
            key={row.name}
            name={row.name}
            value={row.value}
            score={scoreCell(row.item)}
            weighted={weightedCell(row.item)}
            fullMarkHint={row.hint}
          />
        ))}
      </div>
    </section>
  );
};
