// F12 Repeating costs: the list and form (S24, S25), pause, delete, the
// Premium gate, and the database job that adds them on the day.
import { addDays, addMonths, daysIn, today } from "@/lib/dates";
import { recurrenceDate } from "@/lib/recurrence";
import { admin, axe, couple, expect, keypad, must, phoneFor, test, visible } from "./fixtures";

const rule = async (c: Awaited<ReturnType<typeof couple>>, p: Record<string, unknown>) =>
  must(await c.a.sb.rpc("save_recurring_rule", { p: { couple_id: c.id, amount_minor: 50000, category_id: c.cat("rent"), paid_by: c.a.memberId, frequency: "monthly", anchor_on: today(), ...p } }));

/** Puts a rule back to its first date, as if the job hadn't run since then. */
async function rewind(id: string, anchor: string) {
  must(await admin.from("recurring_rules").update({ anchor_on: anchor, next_index: 0, next_due_on: anchor }).eq("id", id));
}
const posted = async (id: string) =>
  must(await admin.from("expenses").select("spent_on, amount_minor, source").eq("recurring_rule_id", id).order("spent_on")) as { spent_on: string; amount_minor: number; source: string }[];

test.describe("F12 repeating costs", () => {
  test("F12-H1 add a monthly cost from Plan; both partners see it", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/plan");
    await p.getByRole("link", { name: /Repeating costs/ }).click();
    await expect(visible(p, "Nothing repeats yet")).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await p.getByRole("link", { name: "Add a repeating cost" }).click();
    await p.getByLabel("Amount").fill("18000");
    await p.getByLabel("Name").fill("Flat rent");
    await p.getByRole("radio", { name: "Rent" }).click();
    await p.getByLabel("First date").fill(addDays(today(), 3));
    await p.getByRole("radio", { name: "3 days" }).click();
    await p.waitForTimeout(400); // let the selected pill finish its colour change before scanning
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: /^Save/ }).click();
    await p.waitForURL(/\/plan\/recurring$/);
    const row = p.getByRole("link", { name: /Flat rent/ });
    await expect(row).toContainText("₹18,000");
    await expect(row).toContainText("Every month");
    await expect(visible(p, "₹18,000", true)).toBeVisible(); // the per-month total
    expect(await axe(p)).toEqual([]);

    const { data } = await admin.from("recurring_rules").select("amount_minor, remind_days_before, auto_post, next_due_on").eq("couple_id", c.id);
    expect(data).toEqual([{ amount_minor: 1800000, remind_days_before: 3, auto_post: true, next_due_on: addDays(today(), 3) }]);

    const q = await phoneFor(browser, c.b, baseURL!, watch);
    await q.goto("/plan/recurring");
    await expect(q.getByRole("link", { name: /Flat rent/ })).toContainText("Priya pays");
  });

  test("F12-H4 Repeat on the add screen: today's expense once, then a monthly cost", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/add");
    await keypad(p, "799");
    await p.getByRole("radio", { name: /Groceries/ }).first().click();
    await p.getByRole("switch", { name: /Repeat every month/ }).click();
    await expect(visible(p, /Added again on the \d+(st|nd|rd|th) of each month/)).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await p.waitForURL(/\/home$/);
    await expect(visible(p, /Saved ₹799 · Groceries · repeats/)).toBeVisible();
    const { data: rules } = await admin.from("recurring_rules").select("id, anchor_on, next_due_on, frequency").eq("couple_id", c.id);
    expect(rules).toHaveLength(1);
    expect(rules![0]).toMatchObject({ anchor_on: today(), next_due_on: recurrenceDate(today(), "monthly", 1), frequency: "monthly" });
    must(await admin.rpc("post_due_recurring"));
    const { count } = await admin.from("expenses").select("id", { count: "exact", head: true }).eq("couple_id", c.id);
    expect(count).toBe(1);
  });

  test("F12-H2 the job adds what's due once, catches up missed dates and keeps day 31 in short months", async () => {
    const c = await couple();
    const r = await rule(c, {});
    // A 31st at least two months back, so the dates cross a short month.
    let m = addMonths(today().slice(0, 7), -2);
    while (daysIn(m) < 31) m = addMonths(m, -1);
    const anchor = `${m}-31`;
    await rewind(r.id, anchor);
    const expected: string[] = [];
    for (let n = 0, d = anchor; d <= today(); d = recurrenceDate(anchor, "monthly", ++n)) expected.push(d);

    must(await admin.rpc("post_due_recurring"));
    must(await admin.rpc("post_due_recurring")); // a second run adds nothing
    const rows = await posted(r.id);
    expect(rows.map((x) => x.spent_on)).toEqual(expected);
    expect(rows.every((x) => x.source === "recurring" && Number(x.amount_minor) === 50000)).toBe(true);
    expect(expected.some((d) => d.slice(8) !== "31")).toBe(true); // at least one short month was clamped

    const { data } = await admin.from("recurring_rules").select("next_due_on").eq("id", r.id).single();
    expect(data!.next_due_on > today()).toBe(true);
  });

  test("F12-H3 an added cost shows in the list with the repeat mark and moves the balance", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const r = await rule(c, { title: "Wi-Fi", amount_minor: 99900, category_id: c.cat("utilities") });
    await rewind(r.id, today());
    must(await admin.rpc("post_due_recurring"));
    const p = await phoneFor(browser, c.b, baseURL!, watch);
    await p.goto("/expenses");
    await expect(p.getByRole("link", { name: /^Wi-Fi, ₹999, .*, repeats$/ })).toBeVisible();
    await p.goto("/balance");
    await expect(visible(p, /You owe Priya ₹499\.50|₹499\.50/)).toBeVisible();
  });

  test("F12-E1 'ask first' sends a nudge on the day instead of adding the expense", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const r = await rule(c, { title: "Maid", auto_post: false });
    await rewind(r.id, today());
    must(await admin.rpc("post_due_recurring"));
    expect(await posted(r.id)).toEqual([]);
    const p = await phoneFor(browser, c.b, baseURL!, watch);
    await p.goto("/activity");
    await expect(visible(p, "Maid is due today, ₹500")).toBeVisible();
    await p.goto("/plan/recurring");
    await expect(p.getByRole("link", { name: /Maid/ })).toContainText("Asks first");
  });

  test("F12-E2 pause stops the job, resume starts it again, delete keeps past expenses", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    // Starts tomorrow: other tests run the job in parallel, and it must not fire before the pause.
    const r = await rule(c, { title: "Gym", anchor_on: addDays(today(), 1) });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/plan/recurring/${r.id}`);
    await p.getByRole("button", { name: "Pause" }).click();
    await p.waitForURL(/\/plan\/recurring$/);
    await expect(p.getByRole("link", { name: /Gym/ })).toContainText("Paused");
    await rewind(r.id, today());
    must(await admin.rpc("post_due_recurring"));
    expect(await posted(r.id)).toEqual([]);

    await p.goto(`/plan/recurring/${r.id}`);
    await expect(visible(p, /Paused\. Nothing is added/)).toBeVisible();
    await p.getByRole("button", { name: "Resume" }).click();
    await p.waitForURL(/\/plan\/recurring$/);
    must(await admin.rpc("post_due_recurring"));
    expect((await posted(r.id)).length).toBe(1);

    await p.goto(`/plan/recurring/${r.id}`);
    await p.getByRole("button", { name: "Delete" }).click();
    await p.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await p.waitForURL(/\/plan\/recurring$/);
    await expect(visible(p, "Nothing repeats yet")).toBeVisible();
    expect((await posted(r.id)).length).toBe(1);
  });

  test("F12-E3 editing a cost changes future dates only", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const r = await rule(c, { title: "Phone plan" });
    await rewind(r.id, today());
    must(await admin.rpc("post_due_recurring"));
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/plan/recurring/${r.id}`);
    await expect(p.getByLabel("Name")).toHaveValue("Phone plan");
    await p.getByLabel("Amount").fill("650");
    await p.getByRole("button", { name: "Save changes" }).click();
    await p.waitForURL(/\/plan\/recurring$/);
    await expect(p.getByRole("link", { name: /Phone plan/ })).toContainText("₹650");
    expect((await posted(r.id)).map((x) => Number(x.amount_minor))).toEqual([50000]);
  });

  test("F12-E4 turning on Repeat for today's expense doesn't add today twice", async () => {
    const c = await couple();
    const r = await rule(c, { start_after: today() });
    expect(r.next_due_on > today()).toBe(true);
    must(await admin.rpc("post_due_recurring"));
    expect(await posted(r.id)).toEqual([]);
  });

  test("F12-N1 without Premium: a pitch on screen, and the database refuses", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    must(await admin.from("entitlement_grants").delete().eq("couple_id", c.id));
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/plan/recurring");
    await expect(visible(p, "Repeating costs come with Premium")).toBeVisible();
    expect(await axe(p)).toEqual([]);
    const { error } = await c.a.sb.rpc("save_recurring_rule", { p: { couple_id: c.id, amount_minor: 100, frequency: "monthly", anchor_on: today() } });
    expect(error).not.toBeNull();
  });

  test("F12-N2 the other couple can't see or change a rule", async () => {
    const c = await couple();
    const d = await couple(["Meera", "Kabir"]);
    const r = await rule(c, {});
    const { data } = await d.a.sb.from("recurring_rules").select("id").eq("id", r.id);
    expect(data).toEqual([]);
    const { error } = await d.a.sb.rpc("delete_recurring_rule", { p_id: r.id });
    expect(error).not.toBeNull();
    const { data: still } = await admin.from("recurring_rules").select("deleted_at").eq("id", r.id).single();
    expect(still!.deleted_at).toBeNull();
  });
});
