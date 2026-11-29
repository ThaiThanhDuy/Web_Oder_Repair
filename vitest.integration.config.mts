import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// DB-dependent tests. Run after `npm run db:up && npm run db:migrate`.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "server-only": fileURLToPath(
        new URL("./src/test/server-only-stub.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    include: [
      "src/**/*.integration.test.ts",
      "scripts/**/*.integration.test.mjs",
    ],
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL ??
        "postgres://app:app_dev_password@localhost:5433/app_dev",
      FORM_TOKEN_SECRET:
        process.env.FORM_TOKEN_SECRET ??
        "integration-test-form-token-secret-000000",
    },
  },
});
