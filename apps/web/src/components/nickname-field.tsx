import { DiceFiveIcon } from "@phosphor-icons/react";
import type { InputHTMLAttributes } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { randomNickname } from "@/lib/nickname";
import { cn } from "@/lib/utils";

/**
 * 统一的「称呼」输入框：记忆由表单层负责（读回 / 提交后保存），
 * 随机按钮生成新称呼并通过 onRandom 写回表单。
 * inputProps 可直接透传 react-hook-form 的 register 返回值或受控 value/onChange。
 */
export const NicknameField = ({
  id,
  label = "称呼",
  placeholder = "怎么称呼你",
  error,
  onRandom,
  className,
  ...inputProps
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label?: string;
  placeholder?: string;
  error?: { message?: string };
  onRandom: (name: string) => void;
  /** 外层容器的布局类（如表单里的栅格跨度）。 */
  className?: string;
}) => (
  <div className={cn("space-y-2", className)}>
    <Label htmlFor={id}>{label}</Label>
    <div className="flex gap-2">
      <Input id={id} maxLength={24} placeholder={placeholder} {...inputProps} />
      <Button
        type="button"
        variant="outline"
        className="shrink-0"
        onClick={() => {
          onRandom(randomNickname());
        }}
        aria-label="随机生成称呼"
      >
        <DiceFiveIcon className="size-4" weight="fill" />
        随机
      </Button>
    </div>
    {error?.message === undefined ? null : (
      <p className="text-destructive text-sm" role="alert">
        {error.message}
      </p>
    )}
  </div>
);
