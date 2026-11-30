import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  // 调研克隆的第三方仓库与本地临时产物，不参与格式化。
  ignorePatterns: [...ultracite.ignorePatterns, ".research", ".tmp"],
});
