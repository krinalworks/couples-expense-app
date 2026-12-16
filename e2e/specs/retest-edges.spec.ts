// Edge cases for the features added in the second build: unlink (S35), the
// settle-up reminder (S29), settlement dates (S16) and the export file name.
import { execFileSync } from "node:child_process";
import { today } from "@/lib/dates";
import { admin, couple, expect, must, phoneFor, test, visible } from "./fixtures";

const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q: string) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const leftEvents = async (id: string) =>
  (must(await admin.from("activity").select("id").eq("couple_id", id).eq("type", "partner_left")) as unknown[]).length;

test.describe("S35 unlink, edges", () => {
  test("S35-E1 double tap on the final Unlink closes the space once", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    const dialog = p.getByRole("alertdialog");
    await dialog.getByRole("textbox").fill("unlink");
    await dialog.getByRole("button", { name: "Unlink" }).dblclick();
    await p.waitForURL("**/setup/profile");
    expect(await leftEvents(c.id)).toBe(1);
  });

  test("S35-E2 keyboard only: reach Unlink, type the word, confirm with Enter", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await p.getByRole("button", { name: "Unlink from Aarav" }).focus();
    await p.keyboard.press("Enter");
    const dialog = p.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    // Focus starts on the safe choice, Cancel; the typing box is a Tab away.
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeFocused();
    for (let i = 0; i < 4 && !(await dialog.getByRole("textbox").evaluate((e) => e === document.activeElement)); i++) await p.keyboard.press("Shift+Tab");
    await expect(dialog.getByRole("textbox")).toBeFocused();
    await p.keyboard.type("unlink");
    await p.keyboard.press("Enter");
    await p.waitForURL("**/setup/profile");
    expect(await leftEvents(c.id)).toBe(1);
  });

  test("S35-E3 offline: unlinking says it needs a connection and changes nothing", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await expect(p.getByRole("button", { name: "Unlink from Aarav" })).toBeVisible();
    await p.context().setOffline(true);
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    const dialog = p.getByRole("alertdialog");
    await dialog.getByRole("textbox").fill("unlink");
    await dialog.getByRole("button", { name: "Unlink" }).click();
    await expect(visible(p, /connection|offline/i)).toBeVisible();
    expect(p.url()).toContain("/settings/unlink");
    await p.context().setOffline(false);
    const row = must(await admin.from("couples").select("status").eq("id", c.id).single()) as { status: string };
    expect(row.status).toBe("active");
  });

  test("S35-E4 the partner has the app open when the space closes: it moves on by itself", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const q = await phoneFor(browser, c.b, baseURL!, watch);
    await q.goto("/home");
    await expect(visible(q, /Priya/)).toBeVisible();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/unlink");
    await p.getByRole("button", { name: "Unlink from Aarav" }).click();
    await p.getByRole("alertdialog").getByRole("textbox").fill("unlink");
    await p.getByRole("alertdialog").getByRole("button", { name: "Unlink" }).click();
    await p.waitForURL("**/setup/profile");
    await q.waitForURL("**/setup/profile", { timeout: 10_000 });
    await expect(visible(q, /Priya closed your shared space on/)).toBeVisible();
  });

  test("S35-N3 after 30 days the copy is gone and the note goes with it", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 640, { title: "Groceries run" });
    must(await c.a.sb.rpc("unlink_couple", { p_couple: c.id }));
    sql(`update couples set unlinked_at = now() - interval '31 days' where id = '${c.id}'`);
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/setup/profile");
    const status = await p.evaluate(async () => (await fetch("/api/export?format=csv&closed=1")).status);
    expect(status).toBe(404);
    await expect(p.getByText(/closed your shared space/)).toHaveCount(0);
  });

  test("S35-N4 someone from another couple can't download a closed couple's copy", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 640, { title: "Groceries run" });
    must(await c.a.sb.rpc("unlink_couple", { p_couple: c.id }));
    const other = await couple(["Meera", "Kabir"]);
    const { data, error } = await other.a.sb.rpc("closed_couple_export");
    expect(JSON.stringify(data ?? "")).not.toContain("Groceries run");
    expect(error).not.toBeNull();
    const p = await phoneFor(browser, other.a, baseURL!, watch);
    await p.goto("/home");
    const body = await p.evaluate(async () => { const r = await fetch("/api/export?format=csv&closed=1"); return `${r.status} ${await r.text()}`; });
    expect(body).toMatch(/^404/);
    expect(body).not.toContain("Groceries run");
  });
});

test.describe("S29 reminder, edges", () => {
  test("S29-E1 no nudge for a couple that only tracks spending, or whose partner hasn't joined", async () => {
    const tracking = await couple(["Isha", "Rohan"]);
    const unjoined = await couple(["Neha", "Dev"], { joined: false });
    const zone = sql(`select name from pg_timezone_names where extract(hour from now() at time zone name) = 19 and name like 'Etc/GMT%' limit 1`);
    for (const id of [tracking.id, unjoined.id]) sql(`update couples set settle_period = 'biweekly', period_anchor = (now() at time zone '${zone}')::date - 13, timezone = '${zone}' where id = '${id}'`);
    // From today on (by the couple's new clock), they only track; nobody owes anybody.
    must(await tracking.a.sb.rpc("set_split_rule", { p: { couple_id: tracking.id, mode: "tracking_only" } }));
    await tracking.add(tracking.a, 800);
    await unjoined.add(unjoined.a, 800, { paid_by: unjoined.a.memberId });
    sql("select public.queue_settle_reminders()");
    for (const id of [tracking.id, unjoined.id]) {
      const r = must(await admin.from("activity").select("id").eq("couple_id", id).eq("type", "settle_reminder")) as unknown[];
      expect(r).toHaveLength(0);
    }
  });
});

test.describe("S16 settlement date, edges", () => {
  test("S16-N1 the database refuses a payment dated in the future", async () => {
    const c = await couple();
    await c.add(c.a, 800);
    const tomorrow = sql(`select (public.couple_today('${c.id}') + 1)::text`);
    const { error } = await c.b.sb.rpc("record_settlement", { p: { couple_id: c.id, from_member_id: c.b.memberId, to_member_id: c.a.memberId, amount_minor: 40000, method: "upi", settled_on: tomorrow, client_id: crypto.randomUUID() } });
    expect(error).not.toBeNull();
    const rows = must(await admin.from("settlements").select("id").eq("couple_id", c.id)) as unknown[];
    expect(rows).toHaveLength(0);
  });
});

test.describe("Export, edges", () => {
  test("EXP-E1 the downloaded file is named with the couple's date, not the server's", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    await c.add(c.a, 100);
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/data");
    const name = await p.evaluate(async () => (await fetch("/api/export?format=csv")).headers.get("content-disposition"));
    expect(name).toContain(`expenses-${today()}.csv`);
  });
});
