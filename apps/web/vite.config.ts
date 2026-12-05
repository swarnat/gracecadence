import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, "../..", "");
  const api =
    "http://127.0.0.1:" + (process.env.API_PORT ?? env.API_PORT ?? "3000");
  return {
    plugins: [vue()],
    server: { proxy: { "/api": api, "/health": api } },
  };
});
