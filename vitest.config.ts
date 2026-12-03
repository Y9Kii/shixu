import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    // Bound jsdom/React contention on developer machines. The 5000ms test timeout
    // and performance assertions stay unchanged; see docs/evaluation/local-food-baseline.md.
    maxWorkers: 2,
    exclude: [...configDefaults.exclude, ".qa/**"],
  },
});
