// Visits every built screen with sample data at phone and desktop width,
// saves phone screenshots for replica-diff, and reports console errors and
// accessibility problems (axe). BASE=http://localhost:3100 node e2e/screens.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const axe = require("axe-core");

const BASE = process.env.BASE ?? "http://localhost:3100";
const OUT = process.env.SHOTS ?? "replica/clone-screens";
const screens = [
  ["S08", "/home"], ["S13", "/expenses"], ["S09-add", "/add"], ["S15", "/balance"], ["S16", "/balance/settle"],
  ["S17", "/insights"], ["S20", "/plan"], ["S26", "/activity"], ["S27", "/settings"], ["S28", "/settings/profile"], ["S29", "/settings/couple"], ["S34", "/settings/data"], ["S07-code", "/join"],
];
const browser = await chromium.launch();
let problems = 0;
for (const [w, h, scale, tag] of [[390, 844, 2, "phone"], [1440, 900, 1, "desktop"]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  const p = await ctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await p.goto(BASE + "/welcome");
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await p.reload();
  await p.getByRole("button", { name: "Explore with sample data" }).click();
  await p.waitForURL("**/home");
  for (const [id, path] of screens) {
    errors.length = 0;
    await p.goto(BASE + path, { waitUntil: "networkidle" });
    await p.waitForTimeout(500);
    if (tag === "phone") await p.screenshot({ path: `${OUT}/${id}.png`, fullPage: true });
    await p.addScriptTag({ content: axe.source });
    const r = await p.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa"] }));
    const overflow = await p.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    const issues = [...errors, ...r.violations.map((v) => `axe ${v.impact} ${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")}`), ...(overflow ? ["page scrolls sideways"] : [])];
    console.log(`${tag} ${id} ${path}: ${issues.length ? issues.join("\n   ") : "ok"}`);
    problems += issues.length;
  }
  if (tag === "phone") {
    // the first expense's detail screen
    await p.goto(BASE + "/expenses");
    await p.locator("main a[href^='/expenses/']").filter({ visible: true }).first().click();
    await p.waitForURL(/\/expenses\/[0-9a-f-]+$/);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/S12.png`, fullPage: true });
    console.log("phone S12 saved");
    await p.goto(BASE + "/insights", { waitUntil: "networkidle" });
    await p.locator("main a[href^='/insights/category/']").filter({ visible: true }).first().click();
    await p.waitForURL(/\/insights\/category\//);
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/S19.png`, fullPage: true });
    console.log("phone S19 saved");
  }
  await ctx.close();
}
await browser.close();
console.log(problems ? `${problems} problems` : "all screens clean");
process.exitCode = problems ? 1 : 0;
