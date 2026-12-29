import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { devApi } from "./server/dev-plugin.ts";

export default defineConfig({
  plugins: [react(), devApi()],
  test: {
    projects: [
      {
        test: {
          name: "logic",
          include: ["{src,shared,server}/**/*.test.ts"],
          exclude: ["**/*.db.test.ts", "**/*.live.test.ts"],
        },
      },
      // Needs the local Supabase, so it runs on request with `npm run test:db`.
      { test: { name: "database", include: ["server/**/*.db.test.ts"] } },
      // Spends the Gemini quota, so it runs only on request with `npm run test:gemini`.
      { test: { name: "gemini", include: ["server/**/*.live.test.ts"] } },
    ],
  },
});
