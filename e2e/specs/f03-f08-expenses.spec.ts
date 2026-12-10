// F03 log a shared expense, F04 personal / for partner / treat, F05 split one
// differently, F06 edit or delete, F07 find, F08 settle up.
import { admin, axe, couple, expect, keypad, must, phoneFor, test, visible } from "./fixtures";
import type { Page } from "@playwright/test";

const shares = async (expenseId: string) =>
  (await admin.from("expense_shares").select("member_id, paid_minor, owed_minor").eq("expense_id", expenseId)).data!;
const lastExpense = async (coupleId: string) =>
  (await admin.from("expenses").select("*").eq("couple_id", coupleId).order("created_at", { ascending: false }).limit(1).single()).data!;
const count = async (coupleId: string) =>
  (await admin.from("expenses").select("id", { count: "exact", head: true }).eq("couple_id", coupleId).is("deleted_at", null)).count;

async function addThroughApp(p: Page, digits: string, category = /Groceries/) {
  await p.goto("/add");
  await keypad(p, digits);
  const chip = p.getByRole("radio", { name: category });
  if (await chip.count()) await chip.first().click();
  else {
    await p.getByRole("button", { name: "All", exact: true }).click();
    await p.getByRole("dialog", { name: "All categories" }).getByRole("button", { name: category }).or(p.getByRole("dialog", { name: "All categories" }).getByRole("radio", { name: category })).first().click();
  }
}

test.describe("F03 log a shared expense", () => {
  test("F03-H1 Priya logs ₹640 groceries; Aarav's phone updates within 2 s; balances both ways", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/home");
    await expect(visible(aarav, "You're square")).toBeVisible();
    await addThroughApp(priya, "640");
    expect(await axe(priya)).toEqual([]);
    const t0 = Date.now();
    await priya.getByRole("button", { name: "Save", exact: true }).click();
    await priya.waitForURL("**/home");
    await expect(visible(aarav, "You owe Priya")).toBeVisible({ timeout: 2000 });
    expect(Date.now() - t0).toBeLessThan(2500);
    await expect(visible(aarav, "₹320")).toBeVisible();
    await expect(visible(priya, "Aarav owes you")).toBeVisible();
    const e = await lastExpense(c.id);
    expect(e.amount_minor).toBe(64000);
    expect(await shares(e.id)).toEqual(expect.arrayContaining([
      { member_id: c.a.memberId, paid_minor: 64000, owed_minor: 32000 },
      { member_id: c.b.memberId, paid_minor: 0, owed_minor: 32000 },
    ]));
  });

  test("F03-E1 no amount or no category: Save explains, nothing is stored", async ({ page, browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    void page;
    await p.goto("/add");
    await p.getByLabel("Amount in rupees").waitFor();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(visible(p, "Enter an amount more than zero.")).toBeVisible();
    await keypad(p, "50");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(visible(p, "Pick a category.")).toBeVisible();
    expect(await count(c.id)).toBe(0);
  });

  test("F03-E2 double tap on Save stores one expense", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "199");
    const save = p.getByRole("button", { name: "Save", exact: true });
    await save.dblclick();
    await p.waitForURL("**/home");
    await p.waitForTimeout(800);
    expect(await count(c.id)).toBe(1);
  });

  test("F03-E3 a large amount (₹10,00,000) is stored exactly and shown with Indian grouping", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "1000000", /Rent/);
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    expect((await lastExpense(c.id)).amount_minor).toBe(100000000);
    await expect(visible(p, "₹5,00,000")).toBeVisible();
  });

  test("F03-E4 name with emoji and accents, and an 80-character limit", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "120", /Coffee/);
    await p.getByRole("button", { name: "Add a name or note" }).click();
    await p.getByLabel("Name (optional)").fill("Café ☕ crème brûlée " + "x".repeat(100));
    expect((await p.getByLabel("Name (optional)").inputValue()).length).toBe(80);
    await p.getByLabel("Name (optional)").fill("Café ☕ crème brûlée");
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    await expect(visible(p, "Café ☕ crème brûlée")).toBeVisible();
  });

  test("F03-E5 paid by the partner who hasn't joined yet", async ({ browser, baseURL, watch }) => {
    const c = await couple(["Priya", "Aarav"], { joined: false });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "300");
    await p.getByRole("radio", { name: /Aarav/ }).first().click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    await expect(visible(p, "You owe Aarav")).toBeVisible();
    expect((await lastExpense(c.id)).paid_by).toBe(c.b.memberId);
  });

  test("F03-E6 a backdated expense (yesterday) is stored on that date", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "80");
    await p.getByRole("radio", { name: "Yesterday" }).click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    const ist = new Date(Date.now() + 5.5 * 3600e3 - 864e5).toISOString().slice(0, 10);
    expect((await lastExpense(c.id)).spent_on).toBe(ist);
  });
});

test.describe("F04 personal, for partner, treat", () => {
  test("F04-H1 a private personal expense is invisible to the partner and doesn't touch the balance", async ({ browser, baseURL, watch }) => {
    const c = await couple(["Priya", "Aarav"], { personalSpace: true });
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(priya, "999", /Gifts/);
    await priya.getByRole("radiogroup", { name: /Who is it for/ }).getByRole("radio", { name: "Me" }).click();
    await priya.getByRole("switch", { name: /Private/ }).click();
    await priya.getByRole("button", { name: /Save privately/ }).click();
    await priya.waitForURL("**/home");
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/expenses");
    await expect(visible(aarav, /No expenses yet|Nothing/)).toBeVisible();
    await expect(visible(aarav, "₹999")).toBeHidden();
    await aarav.goto("/home");
    await expect(visible(aarav, "You're square")).toBeVisible();
  });

  test("F04-E1 with private space off, there's no Private switch", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "50");
    await p.getByRole("radiogroup", { name: /Who is it for/ }).getByRole("radio", { name: "Me" }).click();
    await expect(p.getByRole("switch", { name: /Private/ })).toHaveCount(0);
  });

  test("F04-H2 Treat: Priya pays, Aarav owes nothing", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "1500", /Eating out/);
    await p.getByRole("radio", { name: "Treat" }).click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    await expect(visible(p, "You're square")).toBeVisible();
  });

  test("F04-H3 For partner: Priya pays for Aarav, he owes all of it", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "700", /Health/);
    await p.getByRole("radio", { name: "Aarav" }).last().click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    await expect(visible(p, "Aarav owes you")).toBeVisible();
    await expect(visible(p, "₹700")).toBeVisible();
  });
});

test.describe("F05 split one expense differently", () => {
  test("F05-H1 70/30 for one expense; the usual split is untouched", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "1000");
    await p.getByRole("button", { name: /Change the split for this one/ }).click();
    expect(await axe(p)).toEqual([]);
    await p.getByRole("radio", { name: /%|Percent/ }).first().click();
    await p.getByLabel(/share \(%\)|\(%\)/).first().fill("70");
    await p.getByRole("button", { name: "Done" }).click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL("**/home");
    const e = await lastExpense(c.id);
    expect((await shares(e.id)).find((s) => s.member_id === c.a.memberId)!.owed_minor).toBe(70000);
    const { data: rule } = await admin.from("split_rules").select("slot1_bps").eq("couple_id", c.id).order("effective_from", { ascending: false }).limit(1).single();
    expect(rule!.slot1_bps).toBe(5000);
  });

  test("F05-N1 a percentage over 100 can't be used", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await addThroughApp(p, "1000");
    await p.getByRole("button", { name: /Change the split for this one/ }).click();
    await p.getByRole("radio", { name: /%|Percent/ }).first().click();
    await p.getByLabel(/share \(%\)|\(%\)/).first().fill("130");
    await expect(p.getByRole("button", { name: "Done" })).toBeDisabled();
  });

  test("F05-E1 odd paise: ₹101.01 split equally, the payer absorbs the odd paisa, shares add up", async () => {
    const c = await couple();
    const e = await c.add(c.a, 101.01);
    const s = await shares(e.id);
    expect(s.reduce((n, x) => n + Number(x.owed_minor), 0)).toBe(10101);
    expect(s.find((x) => x.member_id === c.b.memberId)!.owed_minor).toBe(5050);
  });
});

test.describe("F06 edit or delete", () => {
  test("F06-H1 Priya edits the amount; Aarav sees the new amount and balance live", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 400, { title: "Vegetables" });
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/home");
    await expect(visible(aarav, "₹200")).toBeVisible();
    await priya.goto(`/expenses/${e.id}`);
    await priya.getByRole("button", { name: "Edit" }).click();
    await priya.waitForURL("**/edit");
    await priya.getByRole("button", { name: /Delete|Backspace|Erase/i }).first().click();
    for (let i = 0; i < 4; i++) await priya.getByRole("button", { name: /Delete|Backspace|Erase/i }).first().click();
    await keypad(priya, "600");
    await priya.getByRole("button", { name: "Save changes" }).click();
    await expect(visible(aarav, "₹300")).toBeVisible({ timeout: 3000 });
    expect((await lastExpense(c.id)).amount_minor).toBe(60000);
  });

  test("F06-E1 both edit at once: the second save is refused with a clear message, not lost silently", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 400, { title: "Dinner" });
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    await priya.goto(`/expenses/${e.id}/edit`);
    await priya.getByLabel("Amount in rupees").waitFor();
    // Aarav changes it first, from his phone.
    must(await c.b.sb.rpc("save_expense", { p: { id: e.id, version: e.version, couple_id: c.id, client_id: (await lastExpense(c.id)).client_id, amount_minor: 45000, category_id: c.cat("groceries"), paid_by: c.a.memberId } }));
    await keypad(priya, "5");
    await priya.getByRole("button", { name: "Save changes" }).click();
    await expect(visible(priya, /Aarav changed this a moment ago/)).toBeVisible();
    expect((await lastExpense(c.id)).amount_minor).toBe(45000);
  });

  test("F06-H2 delete, then Undo from the toast brings it back", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 250, { title: "Snacks" });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/expenses/${e.id}`);
    await p.getByRole("button", { name: "Delete expense" }).click();
    await p.getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await lastExpense(c.id)).deleted_at, { timeout: 4000 }).toBeNull();
  });

  test("F06-E2 a deleted expense opened from an old link shows Restore, and Restore works", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const e = await c.add(c.a, 250, { title: "Snacks" });
    must(await c.a.sb.rpc("delete_expense", { p_id: e.id }));
    const p = await phoneFor(browser, c.b, baseURL!, watch);
    await p.goto(`/expenses/${e.id}`);
    await p.getByRole("button", { name: "Restore" }).click();
    await expect.poll(async () => (await lastExpense(c.id)).deleted_at, { timeout: 4000 }).toBeNull();
  });

  test("F06-N1 an expense id that doesn't exist shows a friendly not-found", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/expenses/00000000-0000-0000-0000-000000000000");
    await expect(visible(p, "Can't find this expense")).toBeVisible();
  });
});

test.describe("F07 find an expense", () => {
  test("F07-H1 search by name, by amount and by category; no results state", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 640, { title: "Big Bazaar run" });
    await c.add(c.b, 1250, { title: "Pizza night", category_id: c.cat("food_delivery") });
    await c.add(c.a, 99, { title: "Netflix", category_id: c.cat("subscriptions") });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/expenses");
    const box = p.getByPlaceholder("Search by name, note or amount");
    await box.fill("pizza");
    await expect(visible(p, "Pizza night")).toBeVisible();
    await expect(visible(p, "Big Bazaar run")).toBeHidden();
    await box.fill("640");
    await expect(visible(p, "Big Bazaar run")).toBeVisible();
    await expect(visible(p, "Pizza night")).toBeHidden();
    await box.fill("subscriptions");
    await expect(visible(p, "Netflix")).toBeVisible();
    await box.fill("nothing like this");
    await expect(visible(p, /No (matches|expenses|results)|Nothing/)).toBeVisible();
    expect(await axe(p)).toEqual([]);
  });
});

test.describe("F08 settle up", () => {
  test("F08-H1 Aarav settles everything by UPI; both balances go to zero live", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 640);
    await c.add(c.a, 360);
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    await priya.goto("/home");
    await expect(visible(priya, "Aarav owes you")).toBeVisible();
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/balance");
    await aarav.getByRole("button", { name: "Settle up" }).click();
    await aarav.waitForURL("**/balance/settle");
    expect(await axe(aarav)).toEqual([]);
    await aarav.getByRole("button", { name: "Record ₹500" }).click();
    await expect(visible(aarav, "You're square")).toBeVisible();
    await expect(visible(priya, "You're square")).toBeVisible({ timeout: 3000 });
  });

  test("F08-E1 part of it: more than owed is refused", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 1000);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/balance/settle");
    await aarav.getByText("Part of it").click();
    await aarav.getByLabel("Amount").fill("600");
    await expect(visible(aarav, /more than the ₹500 owed/)).toBeVisible();
    await expect(aarav.getByRole("button", { name: /Record/ })).toBeDisabled();
    await aarav.getByLabel("Amount").fill("200");
    await aarav.getByRole("button", { name: "Record ₹200" }).click();
    await aarav.waitForURL(/\/balance$/);
    await expect(visible(aarav, "₹300")).toBeVisible();
  });

  test("F08-E2 double tap on Record stores one payment", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 1000);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/balance/settle");
    await aarav.getByRole("button", { name: "Record ₹500" }).dblclick();
    await aarav.waitForURL(/\/balance$/);
    await aarav.waitForTimeout(800);
    const { count: n } = await admin.from("settlements").select("id", { count: "exact", head: true }).eq("couple_id", c.id);
    expect(n).toBe(1);
  });
});
