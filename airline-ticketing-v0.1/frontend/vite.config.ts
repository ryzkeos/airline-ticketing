import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// the dev server forwards /api to the backend, so the session cookie stays same origin.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/api": "http://localhost:4000" },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test_setup.ts"],
    css: false,
  },
});
