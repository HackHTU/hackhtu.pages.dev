import path from "node:path";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// 与 Wrangler / bot 脚本共用仓库根目录的 .env
const envDir = path.resolve(import.meta.dirname, "../..");

export default defineConfig(() => ({
  envDir,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      // 保留 PWA manifest（可安装），但不再做离线预缓存：
      // 旧 SW 由 self-destroying 脚本自动注销并清空预缓存，
      // 新用户经 injectRegister: false 不再注册 SW。
      selfDestroying: true,
      injectRegister: false,
      devOptions: {
        enabled: false,
      },
      manifest: {
        id: "/",
        name: "Hack HTU",
        short_name: "Hack HTU",
        description:
          "河师大学生工具站：课程评价查询、学校新闻、请假条生成、跨平台位置模拟教程、校园网一键登录脚本、校园生活地图、校园树洞墙和意见反馈。",
        lang: "zh-CN",
        start_url: "/",
        scope: "/",
        display: "standalone",
        background_color: "#ffffff",
        theme_color: "#111111",
        icons: [
          {
            src: "/favicons/android-icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/favicons/apple-touch-icon-180x180.png",
            sizes: "180x180",
            type: "image/png",
          },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/api\//u, /^\/bot\//u],
      },
    }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8788",
        changeOrigin: true,
      },
    },
  },
  preview: {
    port: 4173,
  },
}));
