import { defineConfig } from "vitest/config";

/**
 * Two projects:
 * - node: domain logic, data layer and API tests (`*.test.ts`). The API tests share one test
 *   database, so its files run one at a time (`fileParallelism` is per project: the project's
 *   workers are limited to one).
 * - web:  component tests (`src/web/**\/*.test.tsx`) in jsdom with Testing Library. Each file has its
 *   own jsdom and module graph, so its files run in parallel.
 */
export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          include: ["src/**/*.test.ts"],
          environment: "node",
          fileParallelism: false,
        },
      },
      {
        extends: true,
        define: { __BUILD_ID__: JSON.stringify("test") },
        test: {
          name: "web",
          include: ["src/web/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["./scripts/vitest-dom-setup.ts"],
        },
      },
    ],
  },
});
