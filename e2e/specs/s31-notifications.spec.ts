// S31 Notifications: the settings screen, turning this phone on and off,
// and the server route that sends (or holds back) a push to the partner.
// The browser's push service is replaced by a stand-in that hands out a
// subscription pointing at a small server in this test, so the real
// encryption and sending code in the route runs end to end.
import { createECDH, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:https";
import { stubPush as stub } from "./push-stub";
import { admin, axe, couple, expect, must, phoneFor, test, visible } from "./fixtures";

const b64url = (b: Buffer) => b.toString("base64url");
let server: Server;
let port = 0;
const hits: { path: string; status: number }[] = [];
const statusFor = new Map<string, number>();   // path -> what the "push service" answers

test.beforeAll(async () => {
  server = createServer({ cert: readFileSync("e2e/.certs/push.pem"), key: readFileSync("e2e/.certs/push-key.pem") }, (req, res) => {
    const status = statusFor.get(req.url!) ?? 201;
    hits.push({ path: req.url!, status });
    req.resume();
    req.on("end", () => { res.statusCode = status; res.end(); });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as { port: number }).port;
});
test.afterAll(() => new Promise<void>((r) => server.close(() => r())));

const fakeSub = (tag: string) => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { endpoint: `https://127.0.0.1:${port}/push/${tag}-${b64url(randomBytes(6))}`, keys: { p256dh: b64url(ecdh.getPublicKey()), auth: b64url(randomBytes(16)) } };
};

const stubPush = (page: Parameters<typeof stub>[0], permission: Parameters<typeof stub>[1], sub = fakeSub("x")) => stub(page, permission, sub);
const subsOf = async (userId: string) => must(await admin.from("push_subscriptions").select("endpoint").eq("user_id", userId)) as { endpoint: string }[];
const prefsOf = async (userId: string) => must(await admin.from("notification_prefs").select("partner_activity, budget_alerts, bill_reminders, weekly_summary, quiet_start, quiet_end").eq("user_id", userId).single());

async function hook(activityId: number) {
  const r = await fetch(`${process.env.BASE ?? "http://localhost:3100"}/api/hooks/activity`, {
    method: "POST", headers: { "content-type": "application/json", "x-hook-secret": process.env.PUSH_HOOK_SECRET! }, body: JSON.stringify({ activity_id: activityId }),
  });
  expect(r.status).toBe(200);
  return (await r.json()) as { sent?: number; skipped?: string };
}
async function lastActivity(coupleId: string, type: string) {
  const rows = must(await admin.from("activity").select("id").eq("couple_id", coupleId).eq("type", type).order("id", { ascending: false }).limit(1)) as { id: number }[];
  return rows[0].id;
}
/** Registers a stand-in phone for this person straight in the database. */
async function subscribe(c: Awaited<ReturnType<typeof couple>>, who: "a" | "b", tag: string) {
  const s = fakeSub(tag);
  must(await c[who].sb.from("push_subscriptions").insert({ user_id: c[who].userId, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth_key: s.keys.auth }));
  return s;
}

test.describe("S31 notifications", () => {
  test("S31-H1 turn this phone on, then off", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    const sub = await stubPush(p, "default");
    await p.goto("/settings");
    await p.getByRole("link", { name: "Notifications" }).click();
    const sw = p.getByRole("switch", { name: /Notifications on this device/ });
    await expect(sw).not.toBeChecked();
    expect(await axe(p)).toEqual([]);
    await sw.click();
    await expect(sw).toBeChecked();
    await expect.poll(() => subsOf(c.a.userId)).toEqual([{ endpoint: sub.endpoint }]);
    await p.reload();
    await expect(p.getByRole("switch", { name: /Notifications on this device/ })).toBeChecked();
    await p.getByRole("switch", { name: /Notifications on this device/ }).click();
    await expect(p.getByRole("switch", { name: /Notifications on this device/ })).not.toBeChecked();
    await expect.poll(() => subsOf(c.a.userId)).toEqual([]);
  });

  test("S31-H2 choices and quiet hours are saved for this person only", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await stubPush(p, "granted");
    await p.goto("/settings/notifications");
    await p.getByRole("switch", { name: /Aarav adds or changes something/ }).click();
    await p.getByRole("switch", { name: /Weekly recap/ }).click();
    await expect.poll(async () => (await prefsOf(c.a.userId)).weekly_summary).toBe(false);
    await p.getByRole("switch", { name: /^Quiet hours/ }).click();
    await expect(visible(p, /Quiet from 10 pm until 7 am the next morning/)).toBeVisible();
    await p.getByLabel("Until").fill("22:00");
    await expect(visible(p, "Pick two different times.")).toBeVisible();
    await expect(p.getByRole("button", { name: "Save quiet hours" })).toBeDisabled();
    await p.getByLabel("Until").fill("06:30");
    await p.waitForTimeout(400);
    expect(await axe(p)).toEqual([]);
    await p.getByRole("button", { name: "Save quiet hours" }).click();
    await expect(visible(p, "Quiet hours saved")).toBeVisible();
    expect(await prefsOf(c.a.userId)).toEqual({ partner_activity: false, budget_alerts: true, bill_reminders: true, weekly_summary: false, quiet_start: "22:00:00", quiet_end: "06:30:00" });
    expect((await prefsOf(c.b.userId)).partner_activity).toBe(true);   // Aarav's own settings untouched

    await p.reload();
    await expect(p.getByRole("switch", { name: /Aarav adds or changes something/ })).not.toBeChecked();
    await expect(p.getByLabel("Until")).toHaveValue("06:30");
  });

  test("S31-E1 blocked in the browser: says how to fix it, no switch", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await stubPush(p, "denied");
    await p.goto("/settings/notifications");
    await expect(visible(p, "Notifications are blocked for this app.")).toBeVisible();
    await expect(p.getByRole("switch", { name: /on this device/ })).toHaveCount(0);
    await expect(p.getByRole("switch", { name: /Weekly recap/ })).toBeVisible();
  });

  test("S31-E2 Home asks once, after the install card is gone", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    const sub = await stubPush(p, "default");
    await p.context().addInitScript(() => localStorage.setItem("couples:install-dismissed", "1"));
    await p.goto("/home");
    const turnOn = p.getByRole("button", { name: "Turn on notifications" });
    await expect(turnOn).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await turnOn.click();
    await expect(turnOn).toHaveCount(0);
    await expect.poll(() => subsOf(c.a.userId)).toEqual([{ endpoint: sub.endpoint }]);
    await p.reload();
    await expect(visible(p, "Know when your partner adds something.")).toHaveCount(0);
  });

  test("S31-H3 the partner gets a push; not the person who acted", async () => {
    const c = await couple();
    const aarav = await subscribe(c, "b", "aarav");
    const priya = await subscribe(c, "a", "priya");
    await c.add(c.a, 640);
    const r = await hook(await lastActivity(c.id, "expense_added"));
    expect(r.sent).toBe(1);
    const path = new URL(aarav.endpoint).pathname;
    expect(hits.some((h) => h.path === path)).toBe(true);
    expect(hits.some((h) => h.path === new URL(priya.endpoint).pathname)).toBe(false);
  });

  test("S31-N1 switched off, or in quiet hours: nothing is sent", async () => {
    const c = await couple();
    await subscribe(c, "b", "off");
    must(await c.b.sb.from("notification_prefs").update({ partner_activity: false }).eq("user_id", c.b.userId));
    await c.add(c.a, 120);
    expect((await hook(await lastActivity(c.id, "expense_added"))).sent).toBe(0);

    // Quiet hours that cover right now, in India time, and wrap midnight.
    const now = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
    const h = Number(now.slice(0, 2));
    const pad = (n: number) => `${String((n + 24) % 24).padStart(2, "0")}:00`;
    must(await c.b.sb.from("notification_prefs").update({ partner_activity: true, quiet_start: pad(h - 1), quiet_end: pad(h + 1) }).eq("user_id", c.b.userId));
    await c.add(c.a, 130);
    expect((await hook(await lastActivity(c.id, "expense_added"))).sent).toBe(0);
  });

  test("S31-N2 a phone that's gone is forgotten; nobody can read another person's phones", async () => {
    const c = await couple();
    const gone = await subscribe(c, "b", "gone");
    statusFor.set(new URL(gone.endpoint).pathname, 410);
    await c.add(c.a, 99);
    expect((await hook(await lastActivity(c.id, "expense_added"))).sent).toBe(0);
    expect(await subsOf(c.b.userId)).toEqual([]);

    await subscribe(c, "b", "kept");
    const { data } = await c.a.sb.from("push_subscriptions").select("endpoint").eq("user_id", c.b.userId);
    expect(data).toEqual([]);   // Priya can't see Aarav's phones
    const other = await couple(["Meera", "Kabir"]);
    const { data: prefs } = await other.a.sb.from("notification_prefs").select("user_id").eq("user_id", c.b.userId);
    expect(prefs).toEqual([]);
  });
});

test("S31-H4 the Monday recap reaches both partners with real numbers", async () => {
  const c = await couple();
  const sa = await subscribe(c, "a", "recap-a");
  const sb = await subscribe(c, "b", "recap-b");
  const { data, error } = await admin.from("activity").insert({ couple_id: c.id, type: "weekly_summary", entity_type: "couple", entity_id: c.id,
    diff: { week_total_minor: 520000, usual_week_minor: 400000 } }).select("id").single();
  if (error) throw error;
  expect((await hook(data.id)).sent).toBe(2);
  expect(hits.filter((h) => [sa, sb].some((s) => new URL(s.endpoint).pathname === h.path))).toHaveLength(2);
});
