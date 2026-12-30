// oxlint-disable-next-line react-doctor/no-giant-component -- 单文件 SVG 插画，拆分反而更难维护
export const FitnessTestSvg = ({
  theme = "auto",
}: {
  theme?: "auto" | "light" | "dark";
}) => (
  <svg
    id="fts-root"
    viewBox="0 0 160 120"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden
    className="size-full"
    data-theme={theme}
  >
    {/* oxlint-disable-next-line shadcn/no-inline-styles -- 插画自带作用域样式，无需走设计系统 */}
    <style>
      {`
        #fts-root[data-theme="light"],
        #fts-root[data-theme="auto"] {
          --fts-board: #f4f6fa;
          --fts-stroke: rgba(15, 23, 42, 0.08);
          --fts-surface: #ffffff;
          --fts-bar: #e2e8f2;
          --fts-bar-fill: #3462ad;
          --fts-bar-accent: #7ea6ea;
          --fts-title: #b8c2d3;
          --fts-num: #3462ad;
        }
        #fts-root[data-theme="dark"] {
          --fts-board: #2a2a2f;
          --fts-stroke: rgba(255, 255, 255, 0.08);
          --fts-surface: #323238;
          --fts-bar: #3f3f47;
          --fts-bar-fill: #7ea6ea;
          --fts-bar-accent: #a8c4f0;
          --fts-title: #52525b;
          --fts-num: #a8c4f0;
        }
        @media (prefers-color-scheme: dark) {
          #fts-root[data-theme="auto"] {
            --fts-board: #2a2a2f;
            --fts-stroke: rgba(255, 255, 255, 0.08);
            --fts-surface: #323238;
            --fts-bar: #3f3f47;
            --fts-bar-fill: #7ea6ea;
            --fts-bar-accent: #a8c4f0;
            --fts-title: #52525b;
            --fts-num: #a8c4f0;
          }
        }
      `}
    </style>

    <rect
      x="8"
      y="8"
      width="144"
      height="104"
      rx="14"
      fill="var(--fts-board)"
      stroke="var(--fts-stroke)"
    />

    {/* 计分板 */}
    <rect
      x="22"
      y="22"
      width="76"
      height="76"
      rx="10"
      fill="var(--fts-surface)"
      stroke="var(--fts-stroke)"
    />
    <text
      x="32"
      y="40"
      fontSize="7"
      fontWeight="600"
      letterSpacing="2"
      fill="var(--fts-title)"
    >
      体测总分
    </text>
    <text x="32" y="62" fontSize="22" fontWeight="700" fill="var(--fts-num)">
      96.5
    </text>
    <rect
      x="32"
      y="72"
      width="24"
      height="5"
      rx="2.5"
      fill="var(--fts-bar-accent)"
    />
    <text x="62" y="77" fontSize="7" fill="var(--fts-title)">
      优秀
    </text>

    {/* 各项权重条 */}
    <rect x="106" y="26" width="34" height="6" rx="3" fill="var(--fts-bar)" />
    <rect
      x="106"
      y="26"
      width="26"
      height="6"
      rx="3"
      fill="var(--fts-bar-fill)"
    />
    <rect x="106" y="40" width="34" height="6" rx="3" fill="var(--fts-bar)" />
    <rect
      x="106"
      y="40"
      width="30"
      height="6"
      rx="3"
      fill="var(--fts-bar-fill)"
    />
    <rect x="106" y="54" width="34" height="6" rx="3" fill="var(--fts-bar)" />
    <rect
      x="106"
      y="54"
      width="18"
      height="6"
      rx="3"
      fill="var(--fts-bar-fill)"
    />
    <rect x="106" y="68" width="34" height="6" rx="3" fill="var(--fts-bar)" />
    <rect
      x="106"
      y="68"
      width="24"
      height="6"
      rx="3"
      fill="var(--fts-bar-accent)"
    />

    {/* 秒表 */}
    <circle
      cx="60"
      cy="100"
      r="12"
      fill="var(--fts-surface)"
      stroke="var(--fts-stroke)"
    />
    <path
      d="M60 93v7l4 3"
      stroke="var(--fts-num)"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <rect x="56" y="84" width="8" height="3" rx="1.5" fill="var(--fts-bar)" />
  </svg>
);
