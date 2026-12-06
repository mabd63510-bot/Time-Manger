import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

const HEX_OR_RAW_COLOR =
  "/#[0-9a-fA-F]{3,8}\\b|\\brgba?\\(|\\bhsla?\\(|\\[#[0-9a-fA-F]{3,8}\\]/";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/node_modules/**",
      "**/coverage/**",
      "**/playwright-report/**",
      "**/test-results/**",
      "**/src-tauri/target/**",
      "**/src-tauri/gen/**",
      "docs/**",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    // Design-system rule R-065: no hardcoded colors in components.
    // Hex values may only live in packages/design-tokens.
    files: ["apps/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}", "**/e2e/**"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector: `Literal[value=${HEX_OR_RAW_COLOR}]`,
          message: "Use design tokens instead of hardcoded colors (docs/DESIGN_SYSTEM.md).",
        },
        {
          selector: `TemplateElement[value.raw=${HEX_OR_RAW_COLOR}]`,
          message: "Use design tokens instead of hardcoded colors (docs/DESIGN_SYSTEM.md).",
        },
      ],
    },
  },
);
