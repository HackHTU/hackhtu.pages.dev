import { defineConfig } from "oxlint";
import antiSlop from "ultracite/oxlint/anti-slop";
import core from "ultracite/oxlint/core";
import drizzle from "ultracite/oxlint/drizzle";
import { jsPluginSettings, selectJsPlugins } from "ultracite/oxlint/js-plugins";
import react from "ultracite/oxlint/react";
import shadcn from "ultracite/oxlint/shadcn";
import tanstack from "ultracite/oxlint/tanstack";
import tanstackJsPlugins from "ultracite/oxlint/tanstack/js-plugins";
import vitest from "ultracite/oxlint/vitest";

const jsPlugins = selectJsPlugins(["react-doctor"]);

export default defineConfig({
  env: core.env,
  extends: [
    core,
    react,
    drizzle,
    tanstack,
    vitest,
    tanstackJsPlugins,
    shadcn,
    antiSlop,
    jsPlugins,
  ],
  ignorePatterns: [
    ...core.ignorePatterns,
    "apps/web/src/components/react-bits/**",
    // 调研克隆的第三方仓库与临时产物，不属于本项目代码。
    ".research/**",
    ".tmp/**",
  ],
  jsPlugins: [...jsPlugins.jsPlugins, ...shadcn.jsPlugins],
  options: { typeAware: true },
  overrides: [
    {
      files: ["apps/bot/tests/**/*.test.ts"],
      rules: {
        // Bot 测试使用 bun:test，不自动注入未安装的 Vitest。
        "vitest/prefer-importing-vitest-globals": "off",
        // 内存 SQLite 和 Telegram API 替身仅暴露被测路径需要的接口。
        "typescript/no-unsafe-type-assertion": "off",
        // 模拟 API 保持 Promise 接口，避免 require-await 与自动 async 修复相互冲突。
        "require-await": "off",
      },
    },
    {
      // 手写工具单页：输入、设置、实时预览与下载逻辑内聚在一个组件文件，
      // 拆分会把同一状态的读写打散到多个文件，放宽到 800 行。
      files: ["apps/web/src/pages/tools/handwriting/index.tsx"],
      rules: {
        "max-lines": ["error", { max: 800 }],
        // Blob URL 生命周期必须在 effect 中创建/回收，pageUrls 属于派生但有副作用的缓存。
        "react/set-state-in-effect": "off",
        "react-doctor/no-derived-state": "off",
        "react-doctor/no-derived-state-effect": "off",
        // 输入、设置、背景、进度互相联动，拆 useReducer 反而增加一层分发。
        "react-doctor/prefer-useReducer": "off",
        "react-doctor/no-giant-component": "off",
        // localStorage JSON 边界的 typeof 校验是正当的 I/O 解析。
        "anti-slop/no-runtime-typeof": "off",
        // 文稿输入框需要等宽字体展示 Tab 字符，属于功能需求。
        "shadcn/no-restyle": "off",
        // 进度条动画曲线与项目其余部分一致（cubic-bezier 缓动）。
        "shadcn/no-arbitrary-values": "off",
        // 可选字段与数组索引的防御式判空是刻意的（strict 模式下索引访问不含 undefined）。
        "typescript/strict-boolean-expressions": "off",
        "typescript/no-unsafe-type-assertion": "off",
        // effect 的 early return 分支不携带 cleanup，属于正常模式。
        "typescript/consistent-return": "off",
      },
    },
    {
      // 控制面板：可选字段判空为防御式写法。
      files: ["apps/web/src/pages/tools/handwriting/controls.tsx"],
      rules: {
        "typescript/strict-boolean-expressions": "off",
      },
    },
    {
      // 预览面板：下载回调可为 async（ZIP 打包异步完成）。
      files: ["apps/web/src/pages/tools/handwriting/preview.tsx"],
      rules: {
        "react-doctor/no-array-index-as-key": "off",
        "shadcn/no-arbitrary-values": "off",
        "typescript/no-misused-promises": "off",
        "typescript/strict-void-return": "off",
      },
    },
    {
      // 预览面板：页码导航点基于固定页序，页码即稳定标识。
      files: ["apps/web/src/pages/tools/handwriting/preview.tsx"],
      rules: {
        "react-doctor/no-array-index-as-key": "off",
        "shadcn/no-arbitrary-values": "off",
      },
    },
    {
      // 渲染引擎：逐行移植自 handright 的排版/扰动算法。函数声明风格、
      // 分支复杂度与位运算是算法本体（Gaussian 随机、连通域扰动、CRC 级
      // 掩码操作都依赖位运算）；Worker 的 onmessage 赋值是 Worker 惯用法。
      // 按码点 spread 与 Python 端行为一致（emoji 场景也按 Unicode 码点）。
      // 逐页渲染必须串行（共享同一个带 seed 的随机序列），不能并行。
      files: ["apps/web/src/pages/tools/handwriting/engine/**"],
      rules: {
        "eslint/func-style": "off",
        "eslint/no-plusplus": "off",
        "eslint/no-nested-ternary": "off",
        "typescript/no-non-null-assertion": "off",
        "typescript/no-misused-spread": "off",
        "typescript/no-misused-promises": "off",
        "typescript/strict-void-return": "off",
        "typescript/strict-boolean-expressions": "off",
        "typescript/no-unsafe-type-assertion": "off",
        "eslint/complexity": "off",
        "eslint/max-lines": ["error", { max: 1000 }],
        "eslint/no-bitwise": "off",
        "eslint/no-use-before-define": "off",
        "eslint/no-await-in-loop": "off",
        "eslint/require-await": "off",
        "unicorn/prefer-add-event-listener": "off",
        "unicorn/no-useless-spread": "off",
        "unicorn/no-await-expression-member": "off",
        "unicorn/require-post-message-target-origin": "off",
        "promise/avoid-new": "off",
        "eslint/no-empty-function": "off",
        "react-doctor/async-await-in-loop": "off",
        "anti-slop/no-chained-type-assertions": "off",
        "anti-slop/no-known-value-widening": "off",
      },
    },
  ],
  rules: {
    "max-lines": ["error", { max: 500 }],
  },
  settings: jsPluginSettings,
});
