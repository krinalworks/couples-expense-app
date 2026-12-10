// The vertical slice, end to end: two tabs act as two phones.
// Priya signs up, sets up the couple and invites Aarav; Aarav joins with the
// link; Priya logs ₹640 for groceries; Aarav's Home shows it within 2 seconds
// with the balance moved on both sides.
// Run against a started app: BASE=http://localhost:3100 node e2e/core-loop.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const BASE = process.env.BASE ?? "http://localhost:3100";
const SHOTS = process.env.SHOTS; // folder for screenshots, optional
const fail = (m) => { console.error("FAIL:", m); process.exitCode = 1; };
const ok = (m) => console.log("ok -", m);

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
const errors = [];
const watch = (p, who) => { p.on("pageerror", (e) => errors.push(`${who}: ${e}`)); p.on("console", (m) => m.type() === "error" && errors.push(`${who}: ${m.text()}`)); };
// Next keeps the previous screen mounted but hidden, so only look at visible elements.
const seen = (p, text, opts) => p.getByText(text, opts).filter({ visible: true }).first();
const shot = async (p, name) => SHOTS && p.screenshot({ path: `${SHOTS}/${name}.png` });

const priya = await ctx.newPage(); watch(priya, "priya");
await priya.goto(BASE + "/");
await priya.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await priya.goto(BASE + "/welcome");
await shot(priya, "S01");
await priya.getByLabel("Email").fill("priya@example.com");
await priya.getByRole("button", { name: "Continue with email" }).click();
await priya.waitForURL("**/verify");
await shot(priya, "S02");
await priya.getByLabel(/6-digit code/).fill("123456");
await priya.waitForURL("**/setup/profile");
await priya.getByLabel("Your name").fill("Priya");
await shot(priya, "S03");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/partner");
await priya.getByLabel("Their name").fill("Aarav");
await shot(priya, "S04");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/split");
await shot(priya, "S05");
await priya.getByRole("button", { name: "Next" }).click();
await priya.waitForURL("**/setup/invite");
const codeEl = priya.getByLabel(/^Code:/);
await codeEl.waitFor();
const code = (await codeEl.textContent()).replace(/\s/g, "");
await shot(priya, "S06");
ok(`invite code ${code}`);
await priya.getByRole("button", { name: "Start without them" }).click();
await priya.waitForURL("**/home");
await seen(priya, "hasn't joined yet").waitFor();
ok("Priya is on Home, partner not joined");

const aarav = await ctx.newPage(); watch(aarav, "aarav");
await aarav.goto(`${BASE}/join?code=${code}`);
await seen(aarav, "Priya invited you").waitFor();
await aarav.getByRole("button", { name: "Sign in to join" }).click();
await aarav.waitForURL("**/welcome");
await aarav.getByLabel("Email").fill("aarav@example.com");
await aarav.getByRole("button", { name: "Continue with email" }).click();
await aarav.waitForURL("**/verify");
await aarav.getByLabel(/6-digit code/).fill("123456");
await aarav.waitForURL("**/join**");
await shot(aarav, "S07");
await aarav.getByRole("button", { name: "Join Priya" }).click();
await aarav.waitForURL("**/home");
ok("Aarav joined and is on Home");
await seen(priya, "hasn't joined yet").waitFor({ state: "detached", timeout: 3000 }).then(() => ok("Priya's invite banner went away live"), () => fail("invite banner still showing"));

// Priya logs ₹640 for groceries
await priya.goto(BASE + "/add");
const amount = priya.getByLabel("Amount in rupees");
await amount.waitFor();
for (const k of ["6", "4", "0"]) await priya.getByRole("button", { name: k, exact: true }).click();
await priya.getByRole("radio", { name: /Groceries/ }).click();
await shot(priya, "S09");
const t0 = Date.now();
await priya.getByRole("button", { name: "Save", exact: true }).click();
await priya.waitForURL("**/home");

await seen(aarav, "₹640").waitFor({ timeout: 2000 }).then(
  () => ok(`Aarav sees ₹640 after ${Date.now() - t0} ms`),
  () => fail("Aarav did not see ₹640 within 2 s"),
);
await seen(aarav, "You owe Priya").waitFor({ timeout: 2000 }).then(() => ok("Aarav: You owe Priya"), () => fail("Aarav balance wrong"));
if ((await aarav.getByText("₹320").filter({ visible: true }).count()) > 0) ok("Aarav owes ₹320"); else fail("₹320 not shown to Aarav");
await seen(priya, "Aarav owes you").waitFor({ timeout: 2000 }).then(() => ok("Priya: Aarav owes you"), async () => fail("Priya balance wrong: " + (await priya.locator("main").filter({ visible: true }).innerText()).slice(0, 600)));
await shot(aarav, "S08");

// Aarav opens the expense list and the detail
await aarav.goto(BASE + "/expenses");
await aarav.getByRole("link", { name: /Groceries, ₹640/ }).click();
await aarav.waitForURL("**/expenses/*");
await seen(aarav, "Added by Priya").waitFor().then(() => ok("detail shows who added it"));
await shot(aarav, "S12");
await aarav.getByRole("button", { name: "Delete expense" }).click();
await seen(priya, "Aarav deleted").waitFor({ timeout: 3000 }).catch(() => {});
await seen(priya, "You're square").waitFor({ timeout: 2000 }).then(() => ok("delete moved Priya's balance back to zero"), () => fail("balance after delete"));

if (errors.length) fail("console errors:\n" + errors.join("\n")); else ok("no console errors");
await browser.close();
