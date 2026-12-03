import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["{apps,packages,modules}/*/test/**/*.test.ts"],
  },
});
