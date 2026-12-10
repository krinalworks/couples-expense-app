// Logs an expense with the keyboard only (Definition of done: keyboard can complete the flow).
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.env.BASE ?? "http://localhost:3100";
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 } });
await p.goto(BASE + "/welcome");
await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await p.reload();
await p.getByRole("button", { name: "Explore with sample data" }).click();
await p.waitForURL("**/home");
await p.goto(BASE + "/add");
await p.getByLabel("Amount in rupees").waitFor();
await p.getByLabel("Amount in rupees").focus();
await p.keyboard.type("275");
let guard = 0;
while (guard++ < 40) {
  await p.keyboard.press("Tab");
  const role = await p.evaluate(() => document.activeElement?.getAttribute("role"));
  if (role === "radio") break; // the first category chip
}
await p.keyboard.press("Space");
const picked = await p.evaluate(() => document.activeElement?.textContent);
for (let i = 0; i < 60; i++) {
  await p.keyboard.press("Tab");
  const t = await p.evaluate(() => document.activeElement?.textContent?.trim());
  if (t === "Save") break;
}
await p.keyboard.press("Enter");
await p.waitForURL("**/home", { timeout: 5000 });
const shown = await p.getByText("₹275").filter({ visible: true }).count();
console.log(shown ? `ok - saved ₹275 (${picked}) with the keyboard only` : "FAIL - not on Home list");
process.exitCode = shown ? 0 : 1;
await b.close();
