import { couple, expect, phoneFor, test, visible } from "./fixtures";

test("signed-in phone from injected session", async ({ browser, baseURL, watch }) => {
  const c = await couple();
  await c.add(c.a, 640);
  const p = await phoneFor(browser, c.b, baseURL!, watch);
  await p.goto("/home");
  await expect(visible(p, "You owe Priya")).toBeVisible();
});
