import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";

import { cn } from "@/lib/utils";

/** --reveal-delay 走 CSS 自定义属性（csstype 未收录），扩展声明避免断言。 */
interface DelayStyle extends CSSProperties {
  "--reveal-delay"?: string;
}

export const Reveal = ({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  /** 出现动画的额外延迟（毫秒），用于同屏多卡的级联效果。 */
  delay?: number;
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setShown(true);
          observer.disconnect();
        }
      },
      { threshold: 0.2 }
    );

    const el = ref.current;

    if (el) {
      observer.observe(el);
    }

    return () => {
      observer.disconnect();
    };
  }, []);

  const delayStyle: DelayStyle | undefined =
    delay > 0 ? { "--reveal-delay": `${delay}ms` } : undefined;

  return (
    <div
      ref={ref}
      style={delayStyle}
      className={cn(
        "reveal-delay transition duration-700 ease-out motion-reduce:translate-y-0 motion-reduce:transition-opacity",
        shown ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0",
        className
      )}
    >
      {children}
    </div>
  );
};
