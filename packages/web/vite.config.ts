import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) {
            return undefined;
          }

          if (
            id.includes("/react/") ||
            id.includes("/react-dom/") ||
            id.includes("/react-router-dom/")
          ) {
            return "framework";
          }

          if (id.includes("/antd/") || id.includes("/@ant-design/")) {
            return "antd-vendor";
          }

          if (id.includes("/echarts/") || id.includes("/echarts-for-react/") || id.includes("/zrender/")) {
            return "charts-vendor";
          }

          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173
  }
});
