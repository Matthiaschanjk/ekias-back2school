import { defineConfig } from "vitest/config";

// server/test/private holds the tests that contain real answers. Git ignores it, so it only exists on the owner's computer.
export default defineConfig({ test: { include: ["server/test/**/*.test.ts", "site/test/**/*.test.ts"], testTimeout: 30_000, isolate: false } });
