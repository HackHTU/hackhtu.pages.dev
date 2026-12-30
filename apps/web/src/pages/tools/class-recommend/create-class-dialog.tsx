import type { ClassCategory } from "@hackhtu/contracts";
import { PlusIcon, XIcon } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { TurnstileWidget } from "./turnstile-widget";
import type { CreateFormApi, CreateFormValues } from "./types";

/** 类别与可选模块；每项直接带分类全名，与 contracts 的固定分类一一对应。 */
const CLASS_GROUPS = [
  {
    label: "博约经典",
    category: "博约经典",
    modules: [],
  },
  {
    label: "博约核心",
    category: "博约核心",
    modules: [
      { label: "社会人文", category: "博约核心（社会人文）" },
      { label: "科学思维", category: "博约核心（科学思维）" },
      { label: "公共艺术", category: "博约核心（公共艺术）" },
      { label: "教师教育", category: "博约核心（教师教育）" },
      { label: "健康人生", category: "博约核心（健康人生）" },
      { label: "创新创业", category: "博约核心（创新创业）" },
      { label: "国际视野", category: "博约核心（国际视野）" },
      { label: "西部印象", category: "博约核心（西部印象）" },
    ],
  },
  {
    label: "博约百花",
    category: "博约百花",
    modules: [
      { label: "自然科学", category: "博约百花（自然科学）" },
      { label: "社会科学", category: "博约百花（社会科学）" },
      { label: "人文科学", category: "博约百花（人文科学）" },
    ],
  },
  {
    label: "体育",
    category: "体育",
    modules: [],
  },
  {
    label: "专业必修",
    category: "专业必修",
    modules: [],
  },
  {
    label: "专业选修",
    category: "专业选修",
    modules: [],
  },
] as const satisfies readonly {
  label: string;
  category: ClassCategory;
  modules: readonly { label: string; category: ClassCategory }[];
}[];

const CLASS_METHODS = ["线下", "线上+线下指导"] as const;

/** 常见开课单位，输入时作为候选提示，不强制。 */
const COLLEGE_SUGGESTIONS = [
  "文学院",
  "历史文化学院",
  "政治与公共管理学院",
  "外国语学院",
  "教育学院",
  "商学院",
  "法学院",
  "马克思主义学院",
  "数学与信息科学学院",
  "物理学院",
  "化学化工学院",
  "生命科学学院",
  "水产学院",
  "环境学院",
  "计算机与信息工程学院（人工智能学院）",
  "软件学院",
  "体育学院",
  "音乐舞蹈学院",
  "美术学院",
];

const selectClassName =
  "border-input bg-background text-foreground focus-visible:ring-ring h-9 w-full rounded-lg border px-2 text-sm focus-visible:ring-2 focus-visible:outline-none";

/** 老师名是自由文本；按「、」拆成个人名，空白项丢弃。 */
const parseTeachers = (raw: string | null | undefined): string[] => {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return [];
  }

  return raw
    .split("、")
    .map((part) => part.trim())
    .filter((part) => part !== "");
};

/** 表单主体只在弹窗打开时挂载：老师标签等本地状态随挂载初始化，不需要 effect。 */
const CreateClassForm = ({
  form,
  onSubmit,
  isPending,
  errorMessage,
  onToken,
  turnstileKey,
  turnstileToken,
  onClose,
}: {
  form: CreateFormApi;
  onSubmit: (values: CreateFormValues) => void;
  isPending: boolean;
  errorMessage: string | undefined;
  onToken: (token: string | null) => void;
  turnstileKey: number;
  turnstileToken: string;
  onClose: () => void;
}) => {
  const [group, setGroup] = useState<(typeof CLASS_GROUPS)[number]>(
    CLASS_GROUPS[0]
  );

  const [moduleName, setModuleName] = useState<string>("");

  const [teachers, setTeachers] = useState<string[]>(() =>
    parseTeachers(form.getValues("teacherName"))
  );

  const [teacherDraft, setTeacherDraft] = useState("");

  const selectedModule = group.modules.find(
    (item) => item.label === moduleName
  );

  const addTeachers = () => {
    const known = new Set(teachers);

    const parts = teacherDraft
      .split(/[、,，/]/u)
      .map((part) => part.trim())
      .filter((part) => part !== "" && !known.has(part));

    if (parts.length > 0) {
      const next = [...teachers, ...parts];

      setTeachers(next);
      form.setValue("teacherName", next.join("、"), { shouldValidate: false });
    }

    setTeacherDraft("");
  };

  const removeTeacher = (name: string) => {
    const next = teachers.filter((item) => item !== name);

    setTeachers(next);
    form.setValue("teacherName", next.join("、"), { shouldValidate: false });
  };

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        void form.handleSubmit((values) => {
          onSubmit({
            ...values,
            category: selectedModule?.category ?? group.category,
          });
        })(event);
      }}
    >
      <Label className="sm:col-span-2" htmlFor="new-class-name">
        课程名称
        <Input
          id="new-class-name"
          className="mt-2"
          placeholder="例如：中国古代文学"
          {...form.register("name")}
        />
        {form.formState.errors.name ? (
          <span className="text-destructive mt-1 block text-sm">
            {form.formState.errors.name.message}
          </span>
        ) : null}
      </Label>
      <Label className="sm:col-span-2" htmlFor="new-class-teacher-draft">
        任课老师（选填，可添加多位）
        <div className="mt-2 flex gap-2">
          <Input
            id="new-class-teacher-draft"
            className="flex-1"
            placeholder="输入老师姓名，回车添加"
            value={teacherDraft}
            onChange={(event) => {
              setTeacherDraft(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addTeachers();
              }
            }}
            onBlur={addTeachers}
          />
          <Button
            type="button"
            variant="outline"
            aria-label="添加老师"
            onClick={addTeachers}
          >
            <PlusIcon />
          </Button>
        </div>
        {teachers.length > 0 ? (
          <div className="mt-2 flex flex-wrap gap-2">
            {teachers.map((name) => (
              <span
                className="bg-secondary text-secondary-foreground inline-flex items-center gap-1 rounded-full py-1 pr-1 pl-2.5 text-xs font-semibold"
                key={name}
              >
                {name}
                <button
                  type="button"
                  className="hover:bg-muted rounded-full p-0.5"
                  aria-label={`移除老师 ${name}`}
                  onClick={() => {
                    removeTeacher(name);
                  }}
                >
                  <XIcon size={12} />
                </button>
              </span>
            ))}
          </div>
        ) : null}
        {form.formState.errors.teacherName ? (
          <span className="text-destructive mt-1 block text-sm">
            {form.formState.errors.teacherName.message}
          </span>
        ) : null}
      </Label>
      <Label htmlFor="new-class-group">
        课程类别
        <select
          id="new-class-group"
          className={`${selectClassName} mt-2`}
          value={group.label}
          onChange={(event) => {
            setGroup(
              CLASS_GROUPS.find((item) => item.label === event.target.value) ??
                CLASS_GROUPS[0]
            );
            setModuleName("");
          }}
        >
          {CLASS_GROUPS.map((item) => (
            <option value={item.label} key={item.label}>
              {item.label}
            </option>
          ))}
        </select>
      </Label>
      <Label htmlFor="new-class-module">
        模块
        {group.modules.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {group.label}类不区分模块
          </p>
        ) : (
          <select
            id="new-class-module"
            className={`${selectClassName} mt-2`}
            value={moduleName}
            onChange={(event) => {
              setModuleName(event.target.value);
            }}
          >
            <option value="">不确定模块</option>
            {group.modules.map((item) => (
              <option value={item.label} key={item.label}>
                {item.label}
              </option>
            ))}
          </select>
        )}
      </Label>
      <Label htmlFor="new-class-method">
        授课方式
        <select
          id="new-class-method"
          className={`${selectClassName} mt-2`}
          defaultValue={CLASS_METHODS[0]}
          onChange={(event) => {
            form.setValue("method", event.target.value);
          }}
        >
          {CLASS_METHODS.map((item) => (
            <option value={item} key={item}>
              {item}
            </option>
          ))}
        </select>
      </Label>
      <Label htmlFor="new-class-credits">
        学分
        <Input
          id="new-class-credits"
          className="mt-2"
          type="number"
          min="0"
          max="1000"
          placeholder="选填"
          {...form.register("credits", {
            setValueAs: (value) => (value === "" ? null : Number(value)),
          })}
        />
      </Label>
      <Label htmlFor="new-class-hours">
        学时
        <Input
          id="new-class-hours"
          className="mt-2"
          type="number"
          min="0"
          max="1000"
          placeholder="选填"
          {...form.register("hours", {
            setValueAs: (value) => (value === "" ? null : Number(value)),
          })}
        />
      </Label>
      <Label htmlFor="new-class-college" className="sm:col-span-2">
        开课学院（选填，专业课建议填写）
        <Input
          id="new-class-college"
          className="mt-2"
          placeholder="例如：计算机与信息工程学院（人工智能学院）"
          list="college-suggestions"
          {...form.register("college")}
        />
        <datalist id="college-suggestions">
          {COLLEGE_SUGGESTIONS.map((college) => (
            <option value={college} key={college}>
              {college}
            </option>
          ))}
        </datalist>
      </Label>
      <div className="border-border bg-muted rounded-xl border p-3 sm:col-span-2">
        <TurnstileWidget
          action="class-create"
          key={turnstileKey}
          onToken={onToken}
        />
      </div>
      {form.formState.errors.turnstileToken ? (
        <p className="text-destructive text-sm sm:col-span-2">请先完成验证码</p>
      ) : null}
      {errorMessage === undefined ? null : (
        <p className="text-destructive text-sm sm:col-span-2">{errorMessage}</p>
      )}
      <div className="flex items-center justify-end gap-3 sm:col-span-2">
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            onClose();
          }}
        >
          取消
        </Button>
        <Button
          type="submit"
          disabled={isPending || turnstileToken.length === 0}
        >
          {isPending ? "提交中" : "添加课程"}
        </Button>
      </div>
    </form>
  );
};

export const CreateClassDialog = ({
  open,
  onClose,
  form,
  onSubmit,
  isPending,
  errorMessage,
  onToken,
  turnstileKey,
  turnstileToken,
}: {
  open: boolean;
  onClose: () => void;
  form: CreateFormApi;
  onSubmit: (values: CreateFormValues) => void;
  isPending: boolean;
  errorMessage: string | undefined;
  onToken: (token: string | null) => void;
  turnstileKey: number;
  turnstileToken: string;
}) =>
  open ? (
    <div
      className="bg-foreground/30 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <dialog
        open
        className="border-border bg-background relative max-h-[min(760px,calc(100dvh-2rem))] w-full max-w-2xl overflow-y-auto rounded-3xl border p-5 shadow-2xl sm:p-8"
        aria-labelledby="create-class-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-muted-foreground text-sm font-semibold">
              课程库 / 提交
            </p>
            <h2
              id="create-class-heading"
              className="mt-2 text-2xl font-semibold"
            >
              补充一门新课程
            </h2>
            <p className="text-muted-foreground mt-2 text-sm">
              填写你确认过的课程信息，提交后会立即进入课程库。
            </p>
          </div>
          <button
            type="button"
            className="text-muted-foreground hover:bg-muted focus-visible:ring-ring rounded-full p-2 focus-visible:ring-2 focus-visible:outline-none"
            onClick={() => {
              onClose();
            }}
            aria-label="关闭新增课程"
          >
            <XIcon />
          </button>
        </div>
        <div className="mt-7">
          <CreateClassForm
            form={form}
            onSubmit={onSubmit}
            isPending={isPending}
            errorMessage={errorMessage}
            onToken={onToken}
            turnstileKey={turnstileKey}
            turnstileToken={turnstileToken}
            onClose={onClose}
          />
        </div>
      </dialog>
    </div>
  ) : null;
