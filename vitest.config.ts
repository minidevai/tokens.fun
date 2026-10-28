import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    globals: true,
    environment: "node",
    include: ["**/*.test.ts", "**/*.test.tsx"],
    // Exclude .claude/worktrees — stale git-worktree copies otherwise get globbed
    // and fail the run on divergent imports (they are not the source of truth).
    exclude: ["node_modules", ".next", "**/.claude/worktrees/**"],
    testTimeout: 60000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
    },
  },
});
