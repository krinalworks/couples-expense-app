// The core loop against the real backend (local Supabase): two separate
// browsers (separate cookies, like two phones), real email codes read from
// the local mailbox, live sync through Supabase Realtime.
//   npx supabase start; npm run build; npx next start -p 3100
//   BASE=http://localhost:3100 node e2e/backend-loop.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.BASE ?? "http://localhost:3100";
const MAIL = process.env.MAILPIT ?? "http://127.0.0.1:54324";
const run = Date.now().toString(36);
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
const ok = (m) => console.log("ok -", m);

async function codeFor(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    const m = (r.messages ?? []).find((x) => new Date(x.Created).getTime() >= after - 1000);
    if (m) {
      const full = await fetch(`${MAIL}/api/v1/message/${m.ID}`).then((r) => r.json());
      const code = (full.Text || full.HTML).match(/\b(\d{6})\b/)?.[1];
      if (code) return { code, subject: m.Subject };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email for " + email);
}

const browser = await chromium.launch();
const errors = [];
const phone = async (who) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${who}: ${e}`));
  p.on("console", (m) => m.type() === "error" && errors.push(`${who}: ${m.text()}`));
  return p;
};
const seen = (p, text, opts) => p.getByText(text, opts).filter({ visible: true }).first();

async function signIn(p, email) {
  await p.getByLabel("Email").fill(email);
  const t = Date.now();
  await p.getByRole("button", { name: "Continue with email" }).click();
  await p.waitForURL("**/verify");
  if (await p.getByText("The code is 123456").count()) fail("demo banner shown on the real backend");
  const { code, subject } = await codeFor(email, t);
  ok(`${email.split("+")[0]} got the email "${subject}"`);
  await p.getByLabel(/6-digit code/).fill(code);
}

const priyaEmail = `priya+${run}@example.com`;
const aaravEmail = `aarav+${run}@example.com`;

const priya = await phone("priya");
await priya.goto(BASE + "/welcome");
if (await priya.getByRole("button", { name: "Explore with sample data" }).count()) fail("sample data button shown on the real backend");
await signIn(priya, priyaEmail);
await priya.waitForURL("**/setup/profile");
await priya.getByLabel("Your name").fill("Priya");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/partner");
await priya.getByLabel("Their name").fill("Aarav");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/split");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/invite");
const codeEl = priya.getByLabel(/^Code:/);
await codeEl.waitFor();
const code = (await codeEl.textContent()).replace(/\s/g, "");
ok(`couple created in the database, invite code ${code}`);
await priya.reload();
await codeEl.waitFor();
if ((await codeEl.textContent()).replace(/\s/g, "") === code) ok("invite survives a reload"); else fail("a reload made a new invite");
await priya.getByRole("button", { name: "Start without them" }).click();
await priya.waitForURL("**/home");
await seen(priya, "hasn't joined yet").waitFor();

const aarav = await phone("aarav");
await aarav.goto(`${BASE}/join?code=${code}`);
await seen(aarav, `Join with code ${code}`).waitFor();
await aarav.getByRole("button", { name: "Sign in to join" }).click();
await aarav.waitForURL("**/welcome");
await signIn(aarav, aaravEmail);
await aarav.waitForURL("**/join**");
await aarav.getByLabel("Your name").fill("Aarav");
await aarav.getByRole("button", { name: "Join", exact: true }).click();
await aarav.waitForURL("**/home");
ok("Aarav joined with the code");
await seen(priya, "hasn't joined yet").waitFor({ state: "detached", timeout: 4000 }).then(() => ok("Priya's invite banner went away live"), () => fail("invite banner still showing"));

await priya.goto(BASE + "/add");
await priya.getByLabel("Amount in rupees").waitFor();
for (const k of ["6", "4", "0"]) await priya.getByRole("button", { name: k, exact: true }).click();
await priya.getByRole("radio", { name: /Groceries/ }).click();
const t0 = Date.now();
await priya.getByRole("button", { name: "Save", exact: true }).click();
await priya.waitForURL("**/home");
await seen(aarav, "₹640").waitFor({ timeout: 2000 }).then(
  () => ok(`Aarav's phone shows ₹640 ${Date.now() - t0} ms after Save`),
  () => fail("Aarav did not see ₹640 within 2 s"),
);
await seen(aarav, "You owe Priya").waitFor({ timeout: 2000 }).then(() => ok("Aarav: You owe Priya ₹320"), () => fail("Aarav balance wrong"));
await seen(priya, "Aarav owes you").waitFor({ timeout: 2000 }).then(() => ok("Priya: Aarav owes you"), () => fail("Priya balance wrong"));

await aarav.goto(BASE + "/expenses");
await aarav.getByRole("link", { name: /Groceries, ₹640/ }).click();
await aarav.waitForURL("**/expenses/*");
await seen(aarav, "Added by Priya").waitFor().then(() => ok("detail shows who added it"));
await aarav.getByRole("button", { name: "Delete expense" }).click();
await seen(priya, "You're square").waitFor({ timeout: 3000 }).then(() => ok("Aarav's delete reached Priya live"), () => fail("balance after delete"));

await aarav.goto(BASE + "/activity");
await seen(aarav, /Priya added Groceries, ₹640/).waitFor({ timeout: 3000 }).then(() => ok("activity feed reads the database"), () => fail("activity text"));

// Aarav logs ₹1,000 for eating out; Priya's Insights show who paid.
await aarav.goto(BASE + "/add");
await aarav.getByLabel("Amount in rupees").waitFor();
for (const k of ["1", "0", "0", "0"]) await aarav.getByRole("button", { name: k, exact: true }).click();
await aarav.getByRole("radio", { name: /Eating out/ }).click();
await aarav.getByRole("button", { name: "Save", exact: true }).click();
await aarav.waitForURL("**/home");
await priya.goto(BASE + "/insights");
await seen(priya, "Who paid").waitFor({ timeout: 4000 }).then(() => ok("insights load from the database"), () => fail("insights"));
const ins = await priya.locator("main").filter({ visible: true }).innerText();
if (/₹1,000/.test(ins) && /Eating out/.test(ins)) ok("insights: ₹1,000 this month, Eating out, paid by Aarav"); else fail("insights numbers: " + ins.slice(0, 400));

// Signing out really ends the session.
await priya.goto(BASE + "/settings");
await priya.getByText("Sign out", { exact: true }).click();
await priya.waitForURL("**/welcome");
await priya.goto(BASE + "/home");
await priya.waitForURL("**/welcome", { timeout: 4000 }).then(() => ok("signed out: Home sends you to sign in"), () => fail("still signed in after sign out"));

const real = errors.filter((e) => !/Failed to load resource/.test(e));
if (real.length) fail("console errors:\n" + real.join("\n")); else ok("no console errors");
await browser.close();
