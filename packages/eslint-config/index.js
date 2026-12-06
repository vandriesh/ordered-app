// Shared ESLint config for the backend packages (Node). packages/web keeps its own
// config (React rules); ESLint 10 picks the nearest eslint.config.js per file.
// typescript is pinned to 6.0.3 here because typescript-eslint 8 needs the TS
// compiler API (peer <6.1.0), which TypeScript 7.0 doesn't ship (ADR-0009).
import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["**/dist/", "**/generated/", "**/test-results/", "**/playwright-report/"]),
  {
    files: ["**/*.{ts,js,mjs}"],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      // `_` marks a value that is intentionally unused (e.g. destructured out of an object).
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", destructuredArrayIgnorePattern: "^_" },
      ],
    },
  },
]);
