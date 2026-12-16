// End-to-end tests against the real backend on this machine:
//   npx supabase start
//   npm run build
//   set -a; . ./.env.local; set +a; npx playwright test
// The app server is started for you (or reused if it's already on :3100).
import { defineConfig, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";

// The tests compute dates with the app's own helpers, which use the local
// clock. Couples default to India time, so the test clock must be too, or the
// tests disagree with the app between midnight UTC and midnight IST.
process.env.TZ = "Asia/Kolkata";

// A throwaway certificate for the stand-in push service in the S31 tests:
// web-push only sends over HTTPS, so the app server started here trusts it.
const CERTS = "e2e/.certs";
if (!existsSync(`${CERTS}/push.pem`)) {
  mkdirSync(CERTS, { recursive: true });
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "3650",
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1", "-keyout", `${CERTS}/push-key.pem`, "-out", `${CERTS}/push.pem`], { stdio: "ignore" });
}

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
    env: { NODE_EXTRA_CA_CERTS: `${process.cwd()}/${CERTS}/push.pem` },
    timeout: 60_000,
  },
});
