import cloudflare from "@cloudflare/oxlint-config";
import { defineConfig } from "oxlint";

export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [
    ...cloudflare.ignorePatterns,
    "src/routeTree.gen.ts",
    "dist/**",
    ".output/**",
    ".tanstack/**",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
  ],
  rules: {
    // "utf-8" is the canonical WHATWG label (HTML meta charset, TextDecoder).
    "unicorn/text-encoding-identifier-case": ["error", { withDash: true }],
  },
  overrides: [
    {
      // The production server runs on Bun (see Dockerfile).
      files: ["serve.js"],
      globals: { Bun: "readonly" },
    },
    {
      // React Three Fiber elements (<mesh>, <directionalLight>, <primitive>) take three.js props.
      files: ["src/features/avatar/**/*.tsx"],
      rules: {
        "react/no-unknown-property": "off",
      },
    },
    {
      // React event handlers may return promises; catch rejections in the handler.
      files: ["**/*.tsx"],
      rules: {
        "typescript/no-misused-promises": ["error", { checksVoidReturn: { attributes: false } }],
      },
    },
  ],
});
