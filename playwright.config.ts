// End-to-end tests against the real backend on this machine:
//   npx supabase start
//   npm run build
//   set -a; . ./.env.local; set +a; npx playwright test
// The app server is started for you (or reused if it's already on :3100).
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e/specs",
  timeout: 60_000,
  expect: { timeout: 6_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "e2e/results.json" }]],
  use: {
    baseURL: process.env.BASE ?? "http://localhost:3100",
    trace: "off",
    ...devices["Pixel 7"],
  },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"] } }],
  webServer: {
    command: "npx next start -p 3100",
    url: "http://localhost:3100/welcome",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
