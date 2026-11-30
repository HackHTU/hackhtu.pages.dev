// oxlint-disable-next-line react-doctor/no-giant-component -- 单文件 SVG 插画，拆分反而更难维护
export const HandwritingSvg = ({
  theme = "auto",
}: {
  theme?: "auto" | "light" | "dark";
}) => (
  <svg
    id="hw4k-root"
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 160 120"
    aria-hidden
    className="size-full"
    data-theme={theme}
  >
    {/* oxlint-disable-next-line shadcn/no-inline-styles -- 插画自带作用域样式，无需走设计系统 */}
    <style>
      {`
        #hw4k-root {
          --hw4k-board: #fafafa;
          --hw4k-stripe: rgba(15, 23, 42, 0.05);
          --hw4k-board-stroke: rgba(15, 23, 42, 0.07);
          --hw4k-surface: #ffffff;
          --hw4k-behind: #f3f3f4;
          --hw4k-chrome: #eef1f5;
          --hw4k-empty: #f1f3f6;
          --hw4k-placeholder: #e5e9ef;
          --hw4k-title: #cdd4de;
          --hw4k-icon: #a3abb7;
          --hw4k-icon-secondary: #6b7280;
          --hw4k-accent: #3462ad;
          --hw4k-on-accent: #ffffff;
          --hw4k-button-start: #404859;
          --hw4k-button-end: #273042;
          --hw4k-stroke: rgba(47, 42, 34, 0.08);
          --hw4k-shadow-color: rgb(47, 42, 34);
          --hw4k-shadow-opacity: 0.13;
        }

        #hw4k-root[data-theme="dark"] {
          --hw4k-board: #26262b;
          --hw4k-stripe: rgba(255, 255, 255, 0.035);
          --hw4k-board-stroke: rgba(255, 255, 255, 0.08);
          --hw4k-surface: #323238;
          --hw4k-behind: #393940;
          --hw4k-chrome: #2a2a2f;
          --hw4k-empty: #3a3a40;
          --hw4k-placeholder: #3f3f47;
          --hw4k-title: #52525b;
          --hw4k-icon: #7d828c;
          --hw4k-icon-secondary: #7d828c;
          --hw4k-accent: #7ea6ea;
          --hw4k-on-accent: #ffffff;
          --hw4k-button-start: #404859;
          --hw4k-button-end: #273042;
          --hw4k-stroke: rgba(255, 255, 255, 0.08);
          --hw4k-shadow-color: #000000;
          --hw4k-shadow-opacity: 0.36;
        }

        @media (prefers-color-scheme: dark) {
          #hw4k-root[data-theme="auto"] {
            --hw4k-board: #26262b;
            --hw4k-stripe: rgba(255, 255, 255, 0.035);
            --hw4k-board-stroke: rgba(255, 255, 255, 0.08);
            --hw4k-surface: #323238;
            --hw4k-behind: #393940;
            --hw4k-chrome: #2a2a2f;
            --hw4k-empty: #3a3a40;
            --hw4k-placeholder: #3f3f47;
            --hw4k-title: #52525b;
            --hw4k-icon: #7d828c;
            --hw4k-icon-secondary: #7d828c;
            --hw4k-accent: #7ea6ea;
            --hw4k-on-accent: #ffffff;
            --hw4k-button-start: #404859;
            --hw4k-button-end: #273042;
            --hw4k-stroke: rgba(255, 255, 255, 0.08);
            --hw4k-shadow-color: #000000;
            --hw4k-shadow-opacity: 0.36;
          }
        }

        @media (prefers-reduced-motion: no-preference) {
          #hw4k-root #hw4k-generate-action {
            transform-box: fill-box;
            transform-origin: center;
            animation: hw4k-pop 680ms cubic-bezier(0.22, 1, 0.36, 1) 850ms both;
          }
        }

        @keyframes hw4k-pop {
          0% { transform: scale(0.84); }
          68% { transform: scale(1.05); }
          100% { transform: scale(1); }
        }
      `}
    </style>

    <defs>
      <clipPath id="hw4k-board-clip">
        <rect width="160" height="120" rx="18" />
      </clipPath>
      <clipPath id="hw4k-browser-clip">
        <rect x="19" y="19" width="122" height="82" rx="11" />
      </clipPath>
      <clipPath id="hw4k-paper-clip">
        <rect x="78" y="40" width="61" height="52" rx="10" />
      </clipPath>
      <pattern
        id="hw4k-diagonal-pattern"
        width="7"
        height="7"
        patternUnits="userSpaceOnUse"
        patternTransform="rotate(45)"
      >
        <path d="M0 0V7" stroke="var(--hw4k-stripe)" strokeWidth="1" />
      </pattern>
      <linearGradient id="hw4k-button-gradient" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="var(--hw4k-button-start)" />
        <stop offset="1" stopColor="var(--hw4k-button-end)" />
      </linearGradient>
      <filter
        id="hw4k-shadow"
        x="-20"
        y="-20"
        width="200"
        height="160"
        filterUnits="userSpaceOnUse"
        colorInterpolationFilters="sRGB"
      >
        <feGaussianBlur
          in="SourceAlpha"
          stdDeviation="4.5"
          result="hw4k-blurred-alpha"
        />
        <feOffset
          in="hw4k-blurred-alpha"
          dx="0"
          dy="5"
          result="hw4k-offset-alpha"
        />
        <feFlood
          floodColor="var(--hw4k-shadow-color)"
          floodOpacity="var(--hw4k-shadow-opacity)"
          result="hw4k-shadow-color"
        />
        <feComposite
          in="hw4k-shadow-color"
          in2="hw4k-offset-alpha"
          operator="in"
          result="hw4k-shadow"
        />
        <feMerge>
          <feMergeNode in="hw4k-shadow" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>

    <g clipPath="url(#hw4k-board-clip)">
      <rect width="160" height="120" rx="18" fill="var(--hw4k-board)" />
      <rect width="160" height="120" fill="url(#hw4k-diagonal-pattern)" />
    </g>
    <rect
      x="0.5"
      y="0.5"
      width="159"
      height="119"
      rx="17.5"
      fill="none"
      stroke="var(--hw4k-board-stroke)"
      strokeWidth="1"
    />

    {/* 后面物体：手写工具页面（参数面板 + 预览占位） */}
    <g filter="url(#hw4k-shadow)">
      <rect
        x="19"
        y="19"
        width="122"
        height="82"
        rx="11"
        fill="var(--hw4k-surface)"
        stroke="var(--hw4k-stroke)"
        strokeWidth="1"
      />
      <g clipPath="url(#hw4k-browser-clip)">
        <rect x="19" y="19" width="122" height="17" fill="var(--hw4k-chrome)" />
        <rect
          x="19"
          y="36"
          width="122"
          height="65"
          fill="var(--hw4k-surface)"
        />

        <rect
          x="25"
          y="22"
          width="35"
          height="11"
          rx="5"
          fill="var(--hw4k-surface)"
        />
        <rect
          x="32"
          y="25.5"
          width="18"
          height="4"
          rx="2"
          fill="var(--hw4k-title)"
        />
        <rect
          x="65"
          y="25.5"
          width="21"
          height="4"
          rx="2"
          fill="var(--hw4k-placeholder)"
        />
        <rect
          x="92"
          y="25.5"
          width="16"
          height="4"
          rx="2"
          fill="var(--hw4k-placeholder)"
        />

        {/* 左侧参数面板：标签占位条 + 滑块 */}
        <rect
          x="26"
          y="44"
          width="24"
          height="5"
          rx="2.5"
          fill="var(--hw4k-title)"
        />
        <rect
          x="26"
          y="56"
          width="16"
          height="4"
          rx="2"
          fill="var(--hw4k-placeholder)"
        />
        <rect
          x="26"
          y="63"
          width="38"
          height="3"
          rx="1.5"
          fill="var(--hw4k-placeholder)"
        />
        <circle cx="34" cy="64.5" r="2.6" fill="var(--hw4k-icon)" />
        <rect
          x="26"
          y="74"
          width="16"
          height="4"
          rx="2"
          fill="var(--hw4k-placeholder)"
        />
        <rect
          x="26"
          y="81"
          width="38"
          height="3"
          rx="1.5"
          fill="var(--hw4k-placeholder)"
        />
        <circle cx="52" cy="82.5" r="2.6" fill="var(--hw4k-icon)" />
        <rect
          x="26"
          y="92"
          width="20"
          height="4"
          rx="2"
          fill="var(--hw4k-placeholder)"
        />

        {/* 右侧预览区：空纸张格子 */}
        <rect
          x="72"
          y="44"
          width="62"
          height="52"
          rx="7"
          fill="var(--hw4k-empty)"
        />
        <path
          d="M78 56H128M78 66H128M78 76H128M78 86H118"
          stroke="var(--hw4k-placeholder)"
          strokeWidth="1"
        />
      </g>
      <rect
        x="19"
        y="19"
        width="122"
        height="82"
        rx="11"
        fill="none"
        stroke="var(--hw4k-stroke)"
        strokeWidth="1"
      />
    </g>

    {/* 前面物体：生成结果纸张特写（横线 + 手写墨迹 + 生成按钮） */}
    <g filter="url(#hw4k-shadow)">
      <rect
        x="78"
        y="40"
        width="61"
        height="52"
        rx="10"
        fill="var(--hw4k-surface)"
        stroke="var(--hw4k-stroke)"
        strokeWidth="1"
      />
      <g clipPath="url(#hw4k-paper-clip)">
        <rect x="78" y="40" width="61" height="15" fill="var(--hw4k-chrome)" />
        <rect
          x="84"
          y="45"
          width="20"
          height="4"
          rx="2"
          fill="var(--hw4k-title)"
        />

        {/* 纸张横线 */}
        <path
          d="M84 62H133M84 70H133M84 78H133M84 86H133"
          stroke="var(--hw4k-placeholder)"
          strokeWidth="1"
        />

        {/* 手写墨迹：随性的短笔迹，落在横线上 */}
        <path
          d="M86 69.5C88.5 66.5 90.5 71.5 93 68.5C94.5 66.8 96.5 70 98.5 68.8"
          stroke="var(--hw4k-icon-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M101 69.3C103 67 105 71 107.5 68.6"
          stroke="var(--hw4k-icon-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M86 77.5C89 74.5 91.5 79.5 94.5 76.5C96 75 98 78.5 100 77"
          stroke="var(--hw4k-icon-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M103 77.2C105.5 75 107 79 109.5 76.6"
          stroke="var(--hw4k-icon-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M86 85.5C88 83.5 90 87 92.5 84.8"
          stroke="var(--hw4k-icon-secondary)"
          strokeWidth="1.5"
          strokeLinecap="round"
          fill="none"
        />
      </g>

      {/* 唯一强调动作：生成按钮（石板灰渐变 + 白色线性铅笔图标） */}
      <g id="hw4k-generate-action">
        <rect
          x="115"
          y="82"
          width="18"
          height="7"
          rx="3.5"
          fill="url(#hw4k-button-gradient)"
        />
        <path
          d="M124.7 83.6L126.2 85.1L122.9 88.4H121.4V86.9L124.7 83.6Z"
          fill="none"
          stroke="var(--hw4k-on-accent)"
          strokeWidth="1.1"
          strokeLinejoin="round"
        />
      </g>
    </g>
  </svg>
);
