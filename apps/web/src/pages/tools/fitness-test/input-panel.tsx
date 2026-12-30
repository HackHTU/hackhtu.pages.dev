import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import type { Gender } from "./data";
import { GRADES } from "./input-state";
import type { Grade, InputKey, RawInputs } from "./input-state";

const Field = ({
  label,
  unit,
  value,
  onChange,
  step,
  min,
  max,
  hint,
}: {
  label: string;
  unit: string;
  value: string;
  onChange: (value: string) => void;
  step?: string;
  min?: string;
  max?: string;
  hint?: string;
}) => (
  <div className="space-y-2">
    <Label htmlFor={`ft-${label}`}>
      {label}
      <span className="text-muted-foreground ml-1 font-normal">
        {unit}
        {hint === undefined ? "" : ` · ${hint}`}
      </span>
    </Label>
    <Input
      id={`ft-${label}`}
      type="number"
      inputMode="decimal"
      step={step}
      min={min}
      max={max}
      value={value}
      placeholder="未测"
      onChange={(event) => {
        onChange(event.target.value);
      }}
    />
  </div>
);

export const InputPanel = ({
  gender,
  onGenderChange,
  grade,
  onGradeChange,
  raw,
  setField,
}: {
  gender: Gender;
  onGenderChange: (gender: Gender) => void;
  grade: Grade;
  onGradeChange: (grade: Grade) => void;
  raw: RawInputs;
  setField: (key: InputKey, value: string) => void;
}) => (
  <section className="bg-card border-border space-y-6 rounded-2xl border p-6">
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="space-y-2">
        <p className="text-sm font-semibold">性别</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["male", "男"],
              ["female", "女"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              variant={gender === value ? "default" : "outline"}
              onClick={() => {
                onGenderChange(value);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold">年级</p>
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map((item) => (
            <Button
              key={item}
              type="button"
              variant={grade === item ? "default" : "outline"}
              onClick={() => {
                onGradeChange(item);
              }}
            >
              {item}
            </Button>
          ))}
        </div>
      </div>
    </div>

    <div className="border-border grid gap-4 border-t pt-6 sm:grid-cols-2 lg:grid-cols-4">
      <Field
        label="身高"
        unit="厘米"
        value={raw.heightCm}
        onChange={(value) => {
          setField("heightCm", value);
        }}
        step="0.1"
        min="100"
        max="250"
      />
      <Field
        label="体重"
        unit="千克"
        value={raw.weightKg}
        onChange={(value) => {
          setField("weightKg", value);
        }}
        step="0.1"
        min="20"
        max="200"
      />
      <Field
        label="肺活量"
        unit="毫升"
        value={raw.vitalCapacity}
        onChange={(value) => {
          setField("vitalCapacity", value);
        }}
        min="0"
      />
      <Field
        label="50 米跑"
        unit="秒"
        hint="如 7.5"
        value={raw.sprint50}
        onChange={(value) => {
          setField("sprint50", value);
        }}
        step="0.1"
        min="3"
        max="30"
      />
      <Field
        label="坐位体前屈"
        unit="厘米"
        hint="可为负"
        value={raw.sitAndReach}
        onChange={(value) => {
          setField("sitAndReach", value);
        }}
        step="0.1"
        min="-30"
        max="60"
      />
      <Field
        label="立定跳远"
        unit="厘米"
        value={raw.standingJump}
        onChange={(value) => {
          setField("standingJump", value);
        }}
        min="0"
      />
      <Field
        label={gender === "male" ? "引体向上" : "一分钟仰卧起坐"}
        unit="次"
        value={raw.strength}
        onChange={(value) => {
          setField("strength", value);
        }}
        min="0"
      />
      <div className="space-y-2">
        <Label htmlFor="ft-endurance">
          {gender === "male" ? "1000 米跑" : "800 米跑"}
          <span className="text-muted-foreground ml-1 font-normal">
            分 + 秒
          </span>
        </Label>
        <div className="flex gap-2">
          <Input
            id="ft-endurance"
            type="number"
            inputMode="numeric"
            min="0"
            max="30"
            placeholder="分"
            aria-label="跑步用时（分）"
            value={raw.enduranceMin}
            onChange={(event) => {
              setField("enduranceMin", event.target.value);
            }}
          />
          <Input
            type="number"
            inputMode="decimal"
            step="0.1"
            min="0"
            max="59"
            placeholder="秒"
            aria-label="跑步用时（秒）"
            value={raw.enduranceSec}
            onChange={(event) => {
              setField("enduranceSec", event.target.value);
            }}
          />
        </div>
      </div>
    </div>
  </section>
);
