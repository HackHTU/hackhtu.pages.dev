import { useState } from "react";

import { calculateGrade } from "./calculate";
import type { Gender } from "./data";
import { GraduationPanel } from "./graduation-panel";
import { InputPanel } from "./input-panel";
import { buildInput, EMPTY_RAW, groupOf } from "./input-state";
import type { Grade, InputKey, RawInputs } from "./input-state";
import { ResultPanel } from "./result-panel";

const RulesSection = () => (
  <section className="bg-card border-border space-y-4 rounded-2xl border p-6">
    <h2 className="text-xl font-semibold">评分依据</h2>
    <ul className="text-muted-foreground space-y-3 text-sm leading-7">
      <li>
        单项与权重：体重指数 BMI 15%、肺活量 15%、50 米跑 20%、坐位体前屈
        10%、立定跳远 10%、引体向上（男）/一分钟仰卧起坐（女） 10%、1000
        米跑（男）/800 米跑（女）20%。
      </li>
      <li>
        学年总分 = 标准分 + 附加分，满分 120 分。引体向上、一分钟仰卧起坐与
        1000/800 米跑超过 100 分对应成绩后可加分，单项最多加 10 分。
      </li>
      <li>
        等级评定：90.0 分及以上为优秀，80.0~89.9 分为良好，60.0~79.9
        分为及格，59.9 分及以下为不及格。
      </li>
      <li>
        按《河南师范大学学生体质健康测试管理办法》：测试成绩达到 66.7
        分及以上者，方可参加评优、评先和评定奖学金；毕业时的成绩和等级，按毕业当年学年总分的
        50% 与其他学年总分平均得分的 50% 之和评定；毕业时达不到 50
        分者按结业处理。
      </li>
    </ul>
    <p className="text-muted-foreground text-xs">
      计算结果仅供参考，以学校体质测试中心发布的成绩为准。
    </p>
  </section>
);

/** 校规提示：摘自《河南师范大学学生体质健康测试管理办法（修订）》。 */
const NoticeBanner = () => (
  <aside className="border-primary/30 bg-primary/10 rounded-2xl border p-5">
    <p className="text-primary text-sm font-semibold">学校规定</p>
    <p className="mt-2 text-sm leading-7">
      学生测试成绩评定达到{" "}
      <span className="text-primary font-semibold">66.7 分</span>
      及以上者，方可参加评优、评先和评定奖学金；学生毕业时的成绩和等级，按毕业当年学年总分的
      50% 与其他学年总分平均得分的 50% 之和进行评定。学生毕业时，测试成绩达不到{" "}
      <span className="text-primary font-semibold">50 分</span>
      者按结业处理。
    </p>
    <p className="text-muted-foreground mt-2 text-xs">
      ——《河南师范大学学生体质健康测试管理办法（修订）》
    </p>
  </aside>
);

export const FitnessTestPage = () => {
  const [gender, setGender] = useState<Gender>("male");
  const [grade, setGrade] = useState<Grade>("大一");
  const [raw, setRaw] = useState<RawInputs>(EMPTY_RAW);

  const [graduation, setGraduation] = useState<string[]>(["", "", "", ""]);

  const setField = (key: InputKey, value: string) => {
    setRaw((prev) => ({ ...prev, [key]: value }));
  };

  const input = buildInput(raw);
  const result = calculateGrade(gender, groupOf(grade), input);

  return (
    <main className="min-h-dvh">
      <section className="mx-auto max-w-5xl px-6 pt-24 pb-24">
        <header className="max-w-2xl">
          <p className="text-muted-foreground text-sm font-semibold">
            体质健康工具
          </p>
          <h1 className="mt-3 text-4xl font-semibold md:text-5xl">
            体测计算器
          </h1>
          <p className="text-muted-foreground mt-5 text-lg">
            按《国家学生体质健康标准（2014年修订）》的大学评分表，
            选择性别和年级、填入各项成绩，实时算出单项得分、学年总分和等级。
          </p>
          <p className="text-muted-foreground mt-3 text-base leading-7">
            同时按学校规定提示 66.7 分评优线与 50 分毕业线，并支持估算毕业成绩。
          </p>
        </header>

        <div className="mt-10 space-y-5">
          <NoticeBanner />
          <InputPanel
            gender={gender}
            onGenderChange={setGender}
            grade={grade}
            onGradeChange={setGrade}
            raw={raw}
            setField={setField}
          />
          <ResultPanel
            gender={gender}
            group={groupOf(grade)}
            raw={raw}
            result={result}
            enduranceSeconds={input.endurance}
          />
          <GraduationPanel
            values={graduation}
            onChange={(index, value) => {
              setGraduation((prev) =>
                prev.map((item, i) => (i === index ? value : item))
              );
            }}
          />
          <RulesSection />
        </div>
      </section>
    </main>
  );
};
