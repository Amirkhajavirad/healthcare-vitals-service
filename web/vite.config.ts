import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// `npm run dev` serves the app on :5173 and forwards /api calls to the backend
// on :8000, so the browser only ever talks to one origin (no CORS setup needed).
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: { "/api": "http://localhost:8000" },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    // Only the unit/component tests; the Playwright tests in e2e/ run with `npm run test:e2e`.
    include: ["src/**/*.test.{ts,tsx}"],
    // Let src/test/contrast.test.ts read the real stylesheet (CSS is stubbed out by default).
    css: { include: [/styles\.css/] },
  },
});
