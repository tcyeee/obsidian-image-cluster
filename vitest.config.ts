import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        alias: { obsidian: "/src/test/obsidian.ts" },
        include: ["src/**/*.test.ts"],
    },
});
