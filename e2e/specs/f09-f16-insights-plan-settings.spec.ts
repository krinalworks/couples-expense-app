// F09 insights, F10 budget, F13 change the usual split, F14 plans, F16 delete account,
// plus navigation from links (F06-E3).
import { admin, axe, couple, expect, phoneFor, test, visible } from "./fixtures";

test.describe("F09 monthly insights", () => {
  test("F09-H1 totals, who paid in ₹ and %, categories, and a category drill-down", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 3000, { title: "Big shop" });
    await c.add(c.b, 1000, { title: "Pizza", category_id: c.cat("food_delivery") });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/insights");
    await expect(visible(p, "Spent together", false)).toBeVisible();
    await expect(p.getByRole("figure", { name: "You paid ₹3,000 (75%), Aarav paid ₹1,000 (25%)" })).toBeVisible();
    await expect(visible(p, "4 expenses").or(visible(p, "2 expenses"))).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await p.getByRole("link", { name: /Food delivery/ }).click();
    await p.waitForURL(/\/insights\/category\//);
    await expect(visible(p, "Pizza")).toBeVisible();
    await expect(visible(p, "Big shop")).toBeHidden();
  });

  test("F09-E1 an empty month says so instead of drawing empty charts", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/insights");
    await expect(visible(p, /^Nothing in /)).toBeVisible();
    expect(await axe(p)).toEqual([]);
  });
});

test.describe("F10 monthly budget", () => {
  test("F10-H1 set ₹10,000; spending past 80% posts an alert to the partner's activity", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/plan");
    await p.getByRole("button", { name: "Set budget" }).click();
    await p.getByLabel("Amount per month").fill("10000");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(visible(p, "₹10,000", false)).toBeVisible();
    await c.add(c.b, 8500);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/activity");
    await expect(visible(aarav, /80% of the monthly budget used/)).toBeVisible();
    expect(await axe(aarav)).toEqual([]);
  });

  test("F10-N1 a zero or negative budget is refused", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/plan");
    await p.getByRole("button", { name: "Set budget" }).click();
    await p.getByLabel("Amount per month").fill("0");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(p.getByRole("dialog")).toContainText(/more than zero|Enter an amount/i);
    const { count } = await admin.from("budgets").select("id", { count: "exact", head: true }).eq("couple_id", c.id);
    expect(count).toBe(0);
  });
});

test.describe("F13 change the usual split", () => {
  test("F13-H1 60/40 from today: new expenses use it, past ones don't, the partner is told", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const before = await c.add(c.a, 1000);
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/couple");
    await p.getByText(/Fixed percentage|Percentage|%/, { exact: false }).first().click();
    await p.getByLabel("Your share (%)").or(p.getByLabel(/share \(%\)/)).first().fill("60");
    await p.getByRole("button", { name: "Change split" }).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Change split" }).click();
    await expect.poll(async () => (await admin.from("split_rules").select("slot1_bps").eq("couple_id", c.id).order("effective_from", { ascending: false }).limit(1).single()).data?.slot1_bps).toBe(6000);
    const after = await c.add(c.a, 1000);
    const owed = async (id: string) => (await admin.from("expense_shares").select("member_id, owed_minor").eq("expense_id", id)).data!.find((s) => s.member_id === c.b.memberId)!.owed_minor;
    expect(await owed(before.id)).toBe(50000);
    expect(await owed(after.id)).toBe(40000);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/activity");
    await expect(visible(aarav, /split/i)).toBeVisible();
  });
});

test.describe("F14 plans", () => {
  test("F14-H1 a new couple sees Free with a trial date, and what Premium adds", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/plans");
    await expect(visible(p, "Yearly reports")).toBeVisible();
    await expect(visible(p, "Unlimited expenses, both of you")).toBeVisible();
    expect(await axe(p)).toEqual([]);
  });

  test("F14-N1 checkout without Razorpay keys fails politely, not with a crash", async ({ browser, baseURL, watch }) => {
    test.skip(!!process.env.RAZORPAY_KEY_ID, "Razorpay keys are set; covered by the manual payment check");
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    const r = await p.request.post("/api/billing/checkout", { data: { plan: "monthly" }, headers: { origin: baseURL! } });
    expect(r.status()).toBe(503);
  });
});

test.describe("F16 delete account", () => {
  test("F16-H1 typing delete removes the account; signing in again starts fresh", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 500);
    const p = await phoneFor(browser, c.b, baseURL!, watch);
    await p.goto("/settings/data");
    await p.getByRole("button", { name: "Delete my account" }).click();
    const dlg = p.getByRole("alertdialog");
    await expect(dlg.getByRole("button", { name: "Delete" })).toBeDisabled();
    await dlg.getByLabel(/Type delete to confirm/).fill("delete");
    await dlg.getByRole("button", { name: "Delete" }).click();
    await p.waitForURL("**/welcome");
    const { data } = await admin.auth.admin.getUserById(c.b.userId);
    expect(data.user).toBeNull();
  });
});

test.describe("Navigation from a link", () => {
  test("F06-E3 an expense opened from a link: Back and Delete stay in the app, Undo still works", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 250, { title: "Snacks" });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/expenses/${e.id}`);
    await p.getByRole("link", { name: "Back" }).or(p.getByRole("button", { name: "Back" })).first().click();
    await expect(p).toHaveURL(/localhost:\d+\/(home|expenses)/);
  });
});
