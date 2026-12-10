// SEC: sessions and isolation through the real UI. A11Y: every built screen,
// signed in on the real backend, with an axe scan and no console errors.
import { couple, expect, person, phoneFor, test, visible, axe } from "./fixtures";

test.describe("Security", () => {
  test("SEC-N1 signed out, every app screen sends you to Welcome", async ({ page }) => {
    for (const path of ["/home", "/expenses", "/add", "/insights", "/settings", "/balance"]) {
      await page.goto(path);
      await page.waitForURL("**/welcome");
    }
  });

  test("SEC-N2 another couple's expense link shows not-found, never the expense", async ({ browser, baseURL, watch }) => {
    const ours = await couple();
    const theirs = await couple(["Meera", "Kabir"]);
    const e = await theirs.add(theirs.a, 777, { title: "Their secret dinner" });
    const p = await phoneFor(browser, ours.a, baseURL!, watch);
    await p.goto(`/expenses/${e.id}`);
    await expect(visible(p, "Can't find this expense")).toBeVisible();
    await expect(visible(p, "Their secret dinner")).toBeHidden();
    await p.goto(`/expenses/${e.id}/edit`);
    await expect(visible(p, "Their secret dinner")).toBeHidden();
  });

  test("SEC-N3 a signed-in person without a couple is sent to setup, not to someone else's data", async ({ browser, baseURL, watch }) => {
    const lone = await person("Lone");
    const p = await phoneFor(browser, lone, baseURL!, watch);
    await p.goto("/home");
    await p.waitForURL("**/setup/**");
  });

  test("SEC-N4 the export needs a session and the same origin", async ({ request, baseURL }) => {
    const r = await request.get("/api/export?format=csv", { headers: { origin: baseURL! } });
    expect([401, 403]).toContain(r.status());
  });
});

const SCREENS = ["/home", "/expenses", "/add", "/balance", "/balance/settle", "/insights", "/plan", "/activity",
  "/settings", "/settings/profile", "/settings/couple", "/settings/data", "/settings/plans", "/setup/invite"];

test.describe("Every screen", () => {
  for (const path of SCREENS) {
    test(`A11Y ${path} has no accessibility violations and no errors, with data`, async ({ browser, baseURL, watch }) => {
      const c = await couple();
      const e = await c.add(c.a, 640, { title: "Groceries run" });
      await c.add(c.b, 1250, { title: "Dinner", category_id: c.cat("eating_out") });
      void e;
      const p = await phoneFor(browser, c.a, baseURL!, watch);
      await p.goto(path);
      await p.getByRole("heading").or(p.getByLabel("Amount in rupees")).first().waitFor();
      await p.waitForTimeout(300);
      expect(await axe(p)).toEqual([]);
      const wide = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(wide, "no sideways scrolling").toBe(false);
    });
  }

  test("A11Y expense detail and edit", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 640, { title: "Groceries run" });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/expenses/${e.id}`);
    await expect(visible(p, "Groceries run")).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await p.goto(`/expenses/${e.id}/edit`);
    await p.getByLabel("Amount in rupees").waitFor();
    expect(await axe(p)).toEqual([]);
  });
});
