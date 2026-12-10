// The server routes against local Supabase and a started app:
// Razorpay webhook (signature, idempotency, ordering), billing guards,
// export, the push hook, the daily job and account deletion.
//   set -a; . ./.env.local; set +a
//   BASE=http://localhost:3100 node e2e/routes.mjs
import { createRequire } from "node:module";
import { createHmac, randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { createClient } = require("@supabase/supabase-js");

const BASE = process.env.BASE ?? "http://localhost:3100";
const MAIL = process.env.MAILPIT ?? "http://127.0.0.1:54324";
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SECRET = process.env.SUPABASE_SECRET_KEY;
const WH = process.env.RAZORPAY_WEBHOOK_SECRET;
if (!URL_ || !SECRET || !WH || !process.env.CRON_SECRET || !process.env.PUSH_HOOK_SECRET) { console.error("load .env.local first"); process.exit(2); }
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL_)) { console.error("local Supabase only"); process.exit(2); }
const admin = createClient(URL_, SECRET, { auth: { persistSession: false } });
const run = Date.now().toString(36);
let failed = 0;
const fail = (m) => { console.error("FAIL:", m); failed++; };
const ok = (m) => console.log("ok -", m);
const check = (cond, good, bad) => (cond ? ok(good) : fail(bad ?? good));

async function codeFor(email, after) {
  for (let i = 0; i < 40; i++) {
    const r = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    const m = (r.messages ?? []).find((x) => new Date(x.Created).getTime() >= after - 1000);
    if (m) return (await fetch(`${MAIL}/api/v1/message/${m.ID}`).then((r) => r.json())).Text.match(/\b(\d{6})\b/)[1];
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email");
}
const browser = await chromium.launch();
async function signUp(name, partner) {
  const p = await (await browser.newContext()).newPage();
  const email = `${name.toLowerCase()}+${run}@example.com`;
  await p.goto(BASE + "/welcome");
  await p.getByLabel("Email").fill(email);
  const t = Date.now();
  await p.getByRole("button", { name: "Continue with email" }).click();
  await p.waitForURL("**/verify");
  await p.getByLabel(/6-digit code/).fill(await codeFor(email, t));
  await p.waitForURL("**/setup/profile");
  if (partner) {
    await p.getByLabel("Your name").fill(name);
    await p.getByRole("button", { name: "Next" }).click();
    await p.getByLabel("Their name").fill(partner);
    await p.getByRole("button", { name: "Next" }).click();
    await p.waitForURL("**/setup/split");
    await p.getByRole("button", { name: "Next" }).click();
    await p.waitForURL("**/setup/invite");
  }
  return { p, email };
}
const api = (p, path, init = {}) => p.request.fetch(BASE + path, { ...init, headers: { origin: BASE, "content-type": "application/json", ...(init.headers ?? {}) } });

// --- a couple: Asha (signed in through the app) and Bilal (joins with the code)
const asha = await signUp("Asha", "Bilal");
const code = (await asha.p.getByLabel(/^Code:/).textContent()).replace(/\s/g, "");
const bilal = await signUp("Bilal");
await bilal.p.goto(`${BASE}/join?code=${code}`);
await bilal.p.getByLabel("Your name").fill("Bilal");
await bilal.p.getByRole("button", { name: "Join", exact: true }).click();
await bilal.p.waitForURL("**/home");
const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 });
const ashaId = users.users.find((u) => u.email === asha.email).id;
const bilalId = users.users.find((u) => u.email === bilal.email).id;
const { data: am } = await admin.from("members").select("id, couple_id, slot, user_id").eq("user_id", ashaId).single();
const coupleId = am.couple_id;
const { data: bm } = await admin.from("members").select("id").eq("user_id", bilalId).single();
ok("couple set up through the app");

// --- Razorpay webhook
const sign = (raw) => createHmac("sha256", WH).update(raw).digest("hex");
const subId = `sub_test_${run}`;
const event = (type, status, createdAt, end) => JSON.stringify({
  entity: "event", event: type, created_at: createdAt, contains: ["subscription"],
  payload: { subscription: { entity: { id: subId, plan_id: "plan_test", status, current_end: end, notes: { couple_id: coupleId } } } },
});
const hook = (raw, sig, id) => fetch(BASE + "/api/webhooks/razorpay", { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": id }, body: raw });
const now = Math.floor(Date.now() / 1000);
const activated = event("subscription.activated", "active", now, now + 30 * 86400);
check((await hook(activated, "", "evt_1")).status === 401, "webhook without a signature: 401");
check((await hook(activated, sign(activated + "x"), "evt_1")).status === 401, "webhook with a wrong signature: 401");
const r1 = await hook(activated, sign(activated), `evt_a_${run}`);
check(r1.status === 200, "signed webhook accepted");
const r2 = await (await hook(activated, sign(activated), `evt_a_${run}`)).json();
check(r2.duplicate === true, "the same event again is ignored (idempotent)");
const { count: evCount } = await admin.from("billing_events").select("*", { count: "exact", head: true }).eq("event_id", `evt_a_${run}`);
check(evCount === 1, "stored once in billing_events");
const { data: plan1 } = await admin.rpc("couple_plan", { p_couple: coupleId });
check(plan1 === "premium", "the couple is Premium after activation");
const plansText = await (async () => { await asha.p.goto(BASE + "/settings/plans"); await asha.p.getByText(/Renews/).waitFor({ timeout: 5000 }).catch(() => {}); return asha.p.locator("main").innerText(); })();
check(/Premium/.test(plansText) && /Renews/.test(plansText) && /Cancel Premium/.test(plansText), "Plans screen shows Premium, the renewal date and Cancel", "Plans screen: " + plansText.slice(0, 300));
const older = event("subscription.pending", "pending", now - 600, now + 30 * 86400);
await hook(older, sign(older), `evt_b_${run}`);
const { data: s2 } = await admin.from("subscriptions").select("status").eq("provider_subscription_id", subId).single();
check(s2.status === "active", "an older event arriving late doesn't overwrite a newer state");
const cancelled = event("subscription.cancelled", "cancelled", now + 60, now + 30 * 86400);
await hook(cancelled, sign(cancelled), `evt_c_${run}`);
const { data: s3 } = await admin.from("subscriptions").select("status").eq("provider_subscription_id", subId).single();
check(s3.status === "cancelled", "a cancel event updates the status");

// --- billing routes: guards (no Razorpay keys locally)
check((await api(asha.p, "/api/billing/checkout", { method: "POST", data: { plan: "monthly" }, headers: { origin: "https://evil.example" } })).status() === 403, "checkout from another site: 403");
check((await api(asha.p, "/api/billing/checkout", { method: "POST", data: { plan: "lifetime" } })).status() === 400, "checkout with an unknown plan: 400 (validated)");
const anonCtx = await browser.newContext();
check((await anonCtx.request.post(BASE + "/api/billing/checkout", { data: { plan: "monthly" }, headers: { origin: BASE } })).status() === 401, "checkout when signed out: 401");
const co = await api(asha.p, "/api/billing/checkout", { method: "POST", data: { plan: "monthly" } });
check([503, 409].includes(co.status()), `checkout without Razorpay keys answers ${co.status()}, no crash`);

// --- export
await admin.rpc("prepare_account_deletion", { p_user: "00000000-0000-0000-0000-000000000000" }); // no-op warm-up
const { data: cat } = await admin.from("categories").select("id").eq("couple_id", coupleId).eq("template_key", "groceries").single();
await admin.from("expenses").select("id").limit(1);
const sb = createClient(URL_, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } });
const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: asha.email });
await sb.auth.verifyOtp({ email: asha.email, token: link.properties.email_otp, type: "email" });
await sb.rpc("save_expense", { p: { couple_id: coupleId, client_id: randomUUID(), amount_minor: 64000, title: "=HYPERLINK(\"x\")", category_id: cat.id, paid_by: am.id } });
await sb.rpc("save_expense", { p: { couple_id: coupleId, client_id: randomUUID(), amount_minor: 1500, title: "Asha's secret", category_id: cat.id, paid_by: am.id, scope: "personal", is_private: true } }).then((r) => r.error && sb.rpc("set_personal_space", { p_couple: coupleId, p_enabled: true }).then(() => sb.rpc("save_expense", { p: { couple_id: coupleId, client_id: randomUUID(), amount_minor: 1500, title: "Asha's secret", category_id: cat.id, paid_by: am.id, scope: "personal", is_private: true } })));
const csv = await (await api(bilal.p, "/api/export?format=csv")).text();
check(csv.includes("'=HYPERLINK") && csv.includes("640.00"), "CSV export has the expense, with the formula made harmless");
check(!csv.includes("Asha's secret"), "Bilal's export doesn't include Asha's private expense");
const js = await (await api(asha.p, "/api/export?format=json")).json();
check(js.expenses?.some((e) => e.title === "Asha's secret") && js.members?.length === 2, "Asha's JSON export includes her private expense and both members");
check([401, 403].includes((await anonCtx.request.get(BASE + "/api/export")).status()), "export when signed out: refused");
check((await anonCtx.request.get(BASE + "/api/export", { headers: { "sec-fetch-site": "same-origin" } })).status() === 401, "export when signed out from the app itself: 401");

// --- push hook: Bilal gets Asha's activity, Asha doesn't get her own
const { data: act } = await admin.from("activity").select("id, actor_member_id").eq("couple_id", coupleId).eq("type", "expense_added").eq("actor_member_id", am.id).limit(1).single();
const endpoint = (who) => `https://push.invalid/${who}-${run}`;
await admin.from("push_subscriptions").insert([
  { user_id: ashaId, endpoint: endpoint("asha"), p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth_key: "tBHItJI5svbpez7KI4CCXg" },
  { user_id: bilalId, endpoint: endpoint("bilal"), p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth_key: "tBHItJI5svbpez7KI4CCXg" },
]);
const pushHook = (secret) => fetch(BASE + "/api/hooks/activity", { method: "POST", headers: { "content-type": "application/json", "x-hook-secret": secret }, body: JSON.stringify({ activity_id: act.id }) });
check((await pushHook("wrong")).status === 401, "push hook with a wrong secret: 401");
check((await pushHook(process.env.PUSH_HOOK_SECRET)).status === 200, "push hook with the secret: 200");
const { data: subsAfter } = await admin.from("push_subscriptions").select("endpoint, failure_count").in("endpoint", [endpoint("asha"), endpoint("bilal")]);
const fc = (who) => subsAfter.find((s) => s.endpoint === endpoint(who))?.failure_count;
check(fc("bilal") === 1 && fc("asha") === 0, "push went to Bilal's device only, not to Asha who acted", `push attempts: ${JSON.stringify(subsAfter)}`);

// --- daily job
check((await fetch(BASE + "/api/cron/daily")).status === 401, "daily job without the secret: 401");
const daily = await fetch(BASE + "/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET}` } });
check(daily.status === 200, `daily job runs: ${JSON.stringify(await daily.json()).slice(0, 120)}`);

// --- account deletion
check((await api(bilal.p, "/api/account/delete", { method: "POST", data: { confirm: "yes" } })).status() === 400, "delete without the exact confirmation: 400");
const del = await api(bilal.p, "/api/account/delete", { method: "POST", data: { confirm: "DELETE" } });
check(del.status() === 200, "Bilal deletes his account");
const { data: gone } = await admin.auth.admin.getUserById(bilalId);
check(!gone?.user, "Bilal's login no longer exists");
const { data: coupleAfter } = await admin.from("couples").select("status").eq("id", coupleId).single();
check(coupleAfter.status === "unlinked", "the shared space is closed (purged in 30 days)");
const { data: bilalPush } = await admin.from("push_subscriptions").select("id").eq("user_id", bilalId);
check(!bilalPush?.length, "Bilal's devices are gone too");

await browser.close();
console.log(failed ? `${failed} failure(s)` : "routes: all checks passed");
process.exit(failed ? 1 : 0);
