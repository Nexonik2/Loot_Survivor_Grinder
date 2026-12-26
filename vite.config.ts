import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const env = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;
const appVersion = env?.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) || "0.1.0";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion),
  },
  worker: {
    format: "es",
  },
  server: {
    port: 5173,
    host: true,
  },
});
