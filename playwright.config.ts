import { defineConfig } from "@playwright/test";

// End-to-end launch run-through (spec, milestone 10). Needs a running app with the dev
// WhatsApp provider (sign-in codes on screen) on a seeded test database:
//   npm run db:seed && npm run dev      then, in another terminal:   npm run e2e
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 240_000,
  expect: { timeout: 15_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "off",
  },
});
