// The last partial screens and the way out:
// S14 a custom date range, S16 a date on a settlement, S29 the settle-up
// period (with its reminder job) and the currency, S35 unlinking.
import { admin, axe, couple, expect, must, phoneFor, test, visible } from "./fixtures";

const ist = (offsetDays = 0) => new Date(Date.now() + offsetDays * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

test.describe("S14 date range", () => {
  test("S14-H1 pick dates: only expenses in the range show, the chip says the range", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 111, { spent_on: ist(-20), title: "Old dinner" });
    await c.add(c.a, 222, { spent_on: ist(-5), title: "Middle groceries" });
    await c.add(c.a, 333, { spent_on: ist(0), title: "Today chai" });
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/expenses");
    await expect(visible(p, "Old dinner")).toBeVisible();
    await p.getByRole("button", { name: "Filters" }).click();
    await p.getByRole("radio", { name: "Pick dates" }).or(p.getByRole("button", { name: "Pick dates" })).first().click();
    // Picked backwards on purpose: the later day in From.
    await p.getByRole("textbox", { name: "From", exact: true }).fill(ist(-1));
    await p.getByRole("textbox", { name: "To", exact: true }).fill(ist(-10));
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: "Show results" }).click();
    await expect(visible(p, "Middle groceries")).toBeVisible();
    await expect(p.getByText("Old dinner")).toHaveCount(0);
    await expect(p.getByText("Today chai")).toHaveCount(0);
    await expect(p.getByRole("button", { name: /Remove .* – / }).or(p.getByText(/ – /)).first()).toBeVisible();
  });
});

test.describe("S16 settlement date", () => {
  test("S16-H1 record a payment made three days ago", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 1000);
    const aarav = await phoneFor(browser, c.b, baseURL!, watch);
    await aarav.goto("/balance/settle");
    const when = aarav.getByLabel("When");
    await expect(when).toHaveValue(ist(0));
    await expect(when).toHaveAttribute("max", ist(0));
    await when.fill(ist(-3));
    await aarav.getByRole("button", { name: "Record ₹500" }).click();
    await aarav.waitForURL(/\/balance$/);
    const s = must(await admin.from("settlements").select("settled_on").eq("couple_id", c.id).single()) as { settled_on: string };
    expect(s.settled_on).toBe(ist(-3));
  });
});

test.describe("S29 settle period and currency", () => {
  test("S29-H1 twice a month, then every two weeks from a payday; currency is shown", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/couple");
    await expect(visible(p, "Indian rupee (₹)")).toBeVisible();
    await p.getByText("Twice a month").click();
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(p.getByText("Saved", { exact: true })).toBeVisible();
    let row = must(await admin.from("couples").select("settle_period, period_anchor").eq("id", c.id).single()) as { settle_period: string; period_anchor: string | null };
    expect(row).toEqual({ settle_period: "semi_monthly", period_anchor: null });

    await p.getByText("Every two weeks").click();
    await p.getByLabel("A recent payday").fill(ist(-3));
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: "Save", exact: true }).click();
    await expect(p.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
    row = must(await admin.from("couples").select("settle_period, period_anchor").eq("id", c.id).single()) as typeof row;
    expect(row).toEqual({ settle_period: "biweekly", period_anchor: ist(-3) });
    await p.reload();
    await expect(p.getByRole("radio", { name: /Every two weeks/ })).toBeChecked();
  });

  test("S29-H2 the reminder job nudges a couple who owe on the last day, once", async () => {
    const { execFileSync } = await import("node:child_process");
    const sql = (q: string) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
    const owing = await couple();
    const square = await couple(["Meera", "Kabir"]);
    // Make today the last day of each period: a payday 13 days ago, every two weeks.
    // And put both couples' clocks at 7 pm by picking a zone where it's 19:xx now.
    const zone = sql(`select name from pg_timezone_names where extract(hour from now() at time zone name) = 19 and name like 'Etc/GMT%' limit 1`);
    for (const id of [owing.id, square.id]) sql(`update couples set settle_period = 'biweekly', period_anchor = (now() at time zone '${zone}')::date - 13, timezone = '${zone}' where id = '${id}'`);
    // Logged after the move, so the expense is dated by the couple's new clock.
    await owing.add(owing.a, 800);
    const first = Number(sql("select public.queue_settle_reminders()"));
    expect(first).toBeGreaterThanOrEqual(1);
    expect(Number(sql("select public.queue_settle_reminders()"))).toBe(0);   // not twice
    const mine = must(await admin.from("activity").select("type, diff").eq("couple_id", owing.id).eq("type", "settle_reminder")) as { diff: Record<string, unknown> }[];
    expect(mine).toHaveLength(1);
    expect(mine[0].diff).toMatchObject({ from_member_id: owing.b.memberId, to_member_id: owing.a.memberId, amount_minor: 40000 });
    const none = must(await admin.from("activity").select("id").eq("couple_id", square.id).eq("type", "settle_reminder")) as unknown[];
    expect(none).toHaveLength(0);
    // Ordinary people can't run the job.
    const { error } = await owing.a.sb.rpc("queue_settle_reminders");
    expect(error).not.toBeNull();
  });
});

test.describe("S35 unlink", () => {
  test("S35-H1 unlink: both lose access, both see the note, each can download a copy, others untouched", async ({ browser, baseURL, watch }) => {
    const c = await couple(["Priya", "Aarav"], { personalSpace: true });
    await c.add(c.a, 640, { title: "Groceries run" });
    await c.add(c.b, 90, { title: "Aarav's secret gift", scope: "personal", is_private: true });
    const other = await couple(["Meera", "Kabir"]);
    await other.add(other.a, 500);

    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await expect(visible(p, "Unlink from Aarav?")).toBeVisible();
    await expect(visible(p, /Aarav still owes you/)).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    const dialog = p.getByRole("alertdialog");
    await expect(dialog.getByRole("button", { name: "Unlink" })).toBeDisabled();
    await dialog.getByRole("textbox").fill("unlink");
    await dialog.getByRole("button", { name: "Unlink" }).click();
    await p.waitForURL("**/setup/profile");
    await expect(visible(p, /You closed your shared space with Aarav on/)).toBeVisible();

    const row = must(await admin.from("couples").select("status").eq("id", c.id).single()) as { status: string };
    expect(row.status).toBe("unlinked");
    // Neither partner can read the couple's data any more.
    for (const who of [c.a, c.b]) {
      const r = must(await who.sb.from("expenses").select("id").eq("couple_id", c.id)) as unknown[];
      expect(r).toHaveLength(0);
      const { error } = await who.sb.rpc("save_expense", { p: { couple_id: c.id, client_id: crypto.randomUUID(), amount_minor: 100, category_id: c.cat("groceries"), paid_by: who.memberId } });
      expect(error).not.toBeNull();
    }

    // Aarav opens the app: sent to start again, with a note saying who closed it.
    const q = await phoneFor(browser, c.b, baseURL!, watch);
    await q.goto("/home");
    await q.waitForURL("**/setup/profile");
    await expect(visible(q, /Priya closed your shared space on/)).toBeVisible();

    // Each can still download a copy; Priya's doesn't include Aarav's private expense.
    const csv = await p.evaluate(async () => (await fetch("/api/export?format=csv&closed=1")).text());
    expect(csv).toContain("Groceries run");
    expect(csv).not.toContain("secret gift");
    const json = await q.evaluate(async () => (await fetch("/api/export?format=json&closed=1")).json());
    expect(json.expenses.length).toBeGreaterThanOrEqual(1);

    // The other couple carries on, and can't download Priya and Aarav's copy.
    const o = must(await other.a.sb.from("expenses").select("id").eq("couple_id", other.id)) as unknown[];
    expect(o).toHaveLength(1);
    const { error: e2 } = await other.a.sb.rpc("closed_couple_export");
    expect(e2?.code).toBe("PT404");
  });

  test("S35-N1 Cancel keeps everything as it was", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    await p.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
    await p.getByRole("button", { name: "Keep things as they are" }).click();
    await p.waitForURL(/\/settings$/);
    const row = must(await admin.from("couples").select("status").eq("id", c.id).single()) as { status: string };
    expect(row.status).toBe("active");
  });
});

const PLAN = "premium_monthly";

test.describe("S35 unlink and billing", () => {
  test("S35-N2 a paid plan that can't be cancelled blocks unlinking (never charge a closed space)", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    must(await admin.from("subscriptions").insert({ couple_id: c.id, provider: "razorpay", provider_subscription_id: `sub_test_${c.id.slice(0, 8)}`,
      plan_code: PLAN, status: "active", purchased_by: c.a.userId }));
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    await p.getByRole("alertdialog").getByRole("textbox").fill("unlink");
    await p.getByRole("alertdialog").getByRole("button", { name: "Unlink" }).click();
    await expect(visible(p, "Cancel your Premium plan first, then unlink.")).toBeVisible();
    const row = must(await admin.from("couples").select("status").eq("id", c.id).single()) as { status: string };
    expect(row.status).toBe("active");
  });
});
