import type { ComponentProps } from "react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { calculateGraduation, gradeLevel } from "./calculate";

const YEARS = ["大一", "大二", "大三", "大四"] as const;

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

const isComplete = (values: string[]) =>
  values.every(
    (value) => value.trim() !== "" && Number.isFinite(Number(value))
  );

export const GraduationPanel = ({
  values,
  onChange,
}: {
  values: string[];
  onChange: (index: number, value: string) => void;
}) => {
  const complete = isComplete(values);

  const result = complete ? calculateGraduation(values.map(Number)) : null;

  return (
    <section className="bg-card border-border space-y-5 rounded-2xl border p-6">
      <div>
        <h2 className="text-xl font-semibold">毕业成绩估算</h2>
        <p className="text-muted-foreground mt-2 text-sm leading-6">
          毕业时的成绩和等级，按毕业当年学年总分的 50% 与其他学年总分平均得分的
          50% 之和进行评定。填入四个学年的总分试试。
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {YEARS.map((year, index) => (
          <div className="space-y-2" key={year}>
            <Label htmlFor={`ft-year-${index}`}>
              {year}学年总分
              {index === 3 ? (
                <span className="text-muted-foreground ml-1 font-normal">
                  · 毕业当年
                </span>
              ) : null}
            </Label>
            <Input
              id={`ft-year-${index}`}
              type="number"
              inputMode="decimal"
              min="0"
              max="120"
              placeholder="如 78.5"
              value={values[index]}
              onChange={(event) => {
                onChange(index, event.target.value);
              }}
            />
          </div>
        ))}
      </div>

      {result ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-3xl font-semibold tabular-nums">
              {result.total.toFixed(1)}
              <span className="text-muted-foreground ml-1 text-sm font-normal">
                分
              </span>
            </p>
            <Badge variant={levelVariant(result.level)}>{result.level}</Badge>
          </div>
          <p
            className={
              result.belowFifty
                ? "text-destructive text-sm leading-6"
                : "text-muted-foreground text-sm leading-6"
            }
          >
            {result.belowFifty
              ? "按学校规定，毕业时测试成绩达不到 50 分者按结业处理。"
              : `等级评定为「${gradeLevel(result.total)}」，达到毕业要求。`}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">
          四个学年的总分都填写后自动计算。
        </p>
      )}
    </section>
  );
};
