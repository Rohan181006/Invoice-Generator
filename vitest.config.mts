import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL(".", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    testTimeout: 30000,
    hookTimeout: 60000,
    coverage: {
      provider: "v8",
      reportOnFailure: true,
      reporter: ["text", "json-summary"],
      include: [
        "lib/gst/**",
        "lib/auth/**",
        "lib/tenancy/**",
        "lib/security/**",
        "lib/email/**",
        "schemas/**",
        "services/**",
      ],
    },
  },
});
