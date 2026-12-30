import { ShoppingCartIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { useMemo } from "react";

import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

import {
  CART_REQUIREMENTS,
  classifyCategory,
  splitTeachers,
  summarizeCart,
} from "./cart";
import type { CartGroup, CartItem } from "./cart";

const groupLabels: Record<CartGroup, string> = {
  博约经典: "博约经典",
  博约核心: "博约核心",
  博约百花: "博约百花",
  体育: "体育课",
  专业必修: "专业必修",
  专业选修: "专业选修",
  博约其他: "其他博约",
};

/** 单行进度：学分合计对照最低要求，达标变绿。 */
const ProgressRow = ({
  label,
  credits,
  min,
  hint,
}: {
  label: string;
  credits: number;
  min: number | null;
  hint?: string;
}) => {
  const done = min !== null && credits >= min;

  const percent =
    min === null ? 100 : Math.min(100, Math.round((credits / min) * 100));

  // SAFETY: CSS 自定义属性键需要断言成 CSSProperties；值是「N%」形式的字符串，运行时安全。
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 仅声明 CSS 变量，无类型收窄风险。
  const percentStyle = { "--percent": `${percent}%` } as React.CSSProperties;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold">
          {label}
          {min === null ? null : (
            <span className="text-muted-foreground ml-1.5 text-xs font-normal">
              ≥ {min} 学分
            </span>
          )}
        </span>
        <span
          className={cn(
            "font-semibold tabular-nums",
            done ? "text-primary" : ""
          )}
        >
          {credits} 学分
        </span>
      </div>
      <div className="bg-muted mt-1.5 h-1.5 overflow-hidden rounded-full">
        <div
          className={cn(
            "h-full w-[var(--percent)] rounded-full transition-all duration-500",
            done ? "bg-primary" : "bg-foreground/60"
          )}
          style={percentStyle}
        />
      </div>
      {hint === undefined ? null : (
        <p className="text-muted-foreground mt-1 text-xs">{hint}</p>
      )}
    </div>
  );
};

export const CartPanel = ({
  items,
  onRemove,
  onClear,
}: {
  items: CartItem[];
  onRemove: (id: number) => void;
  onClear: () => void;
}) => {
  const summary = useMemo(() => summarizeCart(items), [items]);

  const groupedItems = useMemo(
    () =>
      items.toSorted(
        (a, b) =>
          Object.keys(groupLabels).indexOf(classifyCategory(a.category)) -
            Object.keys(groupLabels).indexOf(classifyCategory(b.category)) ||
          a.name.localeCompare(b.name, "zh")
      ),
    [items]
  );

  const core = summary.groups["博约核心"];

  return (
    <Card aria-labelledby="cart-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="cart-heading" className="flex items-center gap-2 font-semibold">
          <ShoppingCartIcon />
          选课清单
          {items.length > 0 ? (
            <span className="bg-muted text-muted-foreground rounded-full px-2 py-0.5 text-xs">
              {items.length} 门
            </span>
          ) : null}
        </h2>
        {items.length > 0 ? (
          <button
            type="button"
            className="text-muted-foreground hover:text-destructive inline-flex items-center gap-1 text-xs transition-colors"
            onClick={onClear}
          >
            <TrashIcon size={14} />
            清空
          </button>
        ) : null}
      </div>

      {items.length === 0 ? (
        <p className="text-muted-foreground mt-4 text-sm">
          看上的课点「加入清单」存到这里，只保存在你这台设备的浏览器里，用来对照毕业学分要求。
        </p>
      ) : (
        <>
          <div className="mt-4 space-y-4">
            <ProgressRow
              label="博约通识课合计"
              credits={summary.totalCredits}
              min={CART_REQUIREMENTS.total}
            />
            <ProgressRow
              label="博约经典"
              credits={summary.groups["博约经典"].credits}
              min={CART_REQUIREMENTS.classic}
            />
            <div>
              <ProgressRow
                label="博约核心"
                credits={core.credits}
                min={CART_REQUIREMENTS.core}
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {summary.coreModules.map(({ label, credits }) => (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs tabular-nums",
                      credits >=
                        (CART_REQUIREMENTS.coreModules.find(
                          (item) => item.label === label
                        )?.min ?? 2)
                        ? "bg-primary/10 text-primary"
                        : "bg-muted text-muted-foreground"
                    )}
                    key={label}
                  >
                    {label} {credits}/2
                  </span>
                ))}
              </div>
              <p className="text-muted-foreground mt-1.5 text-xs">
                教师教育模块是非师范专业选修，不计入上面的最低项。
              </p>
            </div>
            <ProgressRow
              label="博约百花"
              credits={summary.groups["博约百花"].credits}
              min={CART_REQUIREMENTS.diverse}
              hint="要求跨学科选修，理工科建议选社科或人文类。"
            />
            <ProgressRow
              label="体育课"
              credits={summary.groups["体育"].credits}
              min={null}
              hint="体育课单独正选，不计入博约 18 学分。"
            />
            <ProgressRow
              label="专业必修"
              credits={summary.groups["专业必修"].credits}
              min={null}
              hint={`已选 ${summary.groups["专业必修"].count} 门；必修课通过即可，无学分下限。`}
            />
            <ProgressRow
              label="专业选修"
              credits={summary.groups["专业选修"].credits}
              min={null}
              hint={`已选 ${summary.groups["专业选修"].count} 门；各专业要求不同，按你的培养方案核对。`}
            />
          </div>

          {summary.warnings.length > 0 ? (
            <ul
              className="border-accent bg-accent text-accent-foreground mt-4 space-y-1.5 rounded-xl border p-3 text-xs"
              aria-label="选课提醒"
            >
              {summary.warnings.map((warning) => (
                <li key={warning.kind}>{warning.text}</li>
              ))}
            </ul>
          ) : null}

          <ul className="mt-4 space-y-2">
            {groupedItems.map((item) => {
              const teachers = splitTeachers(item.teacherName);

              return (
                <li
                  className="border-border flex items-center justify-between gap-2 rounded-xl border px-3 py-2"
                  key={item.id}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">
                      {item.name}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {groupLabels[classifyCategory(item.category)]} ·{" "}
                      {item.credits ?? "—"} 学分
                      {item.college === null ||
                      item.college === undefined ||
                      item.college === ""
                        ? ""
                        : ` · ${item.college}`}
                      {teachers.length > 0 ? ` · ${teachers.join("、")}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="text-muted-foreground hover:text-destructive shrink-0 rounded-full p-1.5 transition-colors"
                    aria-label={`从清单移除 ${item.name}`}
                    onClick={() => {
                      onRemove(item.id);
                    }}
                  >
                    <XIcon size={16} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Card>
  );
};
