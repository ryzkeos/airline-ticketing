import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// the dev server forwards /api to the backend, so the session cookie stays same origin.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 6002,
    strictPort: true,
    allowedHosts: true,
    proxy: { "/api": "http://localhost:4002" },
  },
  preview: {
    host: "0.0.0.0",
    port: 6002,
    strictPort: true,
    allowedHosts: true,
    proxy: { "/api": "http://localhost:4002" },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test_setup.ts"],
    css: false,
  },
});
