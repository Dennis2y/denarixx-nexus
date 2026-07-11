// @ts-check
import js from "@eslint/js";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";
import prettier from "eslint-config-prettier";
import globals from "globals";

export default [
  {
    ignores: [
      "**/dist/**",
      "**/build/**",
      "**/node_modules/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/*.config.js",
      "**/*.config.ts"
    ]
  },
  js.configs.recommended,
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true }
      },
      globals: {
        ...globals.node
      }
    },
    plugins: {
      "@typescript-eslint": tseslint
    },
    rules: {
      ...tseslint.configs.recommended.rules,
      // TypeScript's own compiler is the source of truth for undefined
      // identifiers (including ambient types like the NodeJS namespace);
      // no-undef reliably false-positives on those in TS files, so it's
      // disabled here per typescript-eslint's own guidance and left on
      // implicitly for the config/build JS files instead.
      "no-undef": "off",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }
      ],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["warn", { allow: ["warn", "error"] }]
    }
  },
  {
    // Browser-only globals for the console app (document/window etc.),
    // layered on top of the shared node globals above since Vite's dev
    // tooling still runs under node.
    files: ["apps/nexus-console/**/*.ts", "apps/nexus-console/**/*.tsx"],
    languageOptions: {
      globals: {
        ...globals.browser
      }
    }
  },
  {
    // CLI scripts print operator-facing output to stdout by design - this
    // is not application logging (which goes through pino), so plain
    // console.log is appropriate here.
    files: ["scripts/**/*.ts"],
    rules: {
      "no-console": "off"
    }
  },
  prettier
];
