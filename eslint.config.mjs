import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

export default defineConfig([
  ...nextCoreWebVitals,
  ...nextTypescript,
  prettier,
  globalIgnores([
    ".next/**",
    "node_modules/**",
    "coverage/**",
    "drizzle/**",
    "docs/**",
    ".claude/**",
    "next-env.d.ts",
  ]),
]);
