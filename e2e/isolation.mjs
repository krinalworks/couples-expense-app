// Data isolation against the real backend (local Supabase): a person in
// another couple, and someone not signed in, get nothing of couple A back,
// through every table, every RPC and the realtime channels. A private
// expense stays hidden from the partner too.
//   npx supabase start
import { createRequire } from "node:module";
import { randomUUID } from "node:crypto";
const require = createRequire(import.meta.url);
const { createClient } = require("@supabase/supabase-js");

// Keys come from the environment (never from this file):
//   set -a; . ./.env.local; set +a; node e2e/isolation.mjs
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const SECRET = process.env.SUPABASE_SECRET_KEY;
if (!URL || !KEY || !SECRET) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY (see .env.example).");
  process.exit(2);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL) && process.env.ALLOW_REMOTE !== "1") {
  console.error("This test creates users. Run it against local Supabase, or set ALLOW_REMOTE=1 for a test project.");
  process.exit(2);
}
let failed = 0;
const fail = (m) => { console.error("FAIL:", m); failed++; process.exitCode = 1; };
const ok = (m) => console.log("ok -", m);
const admin = createClient(URL, SECRET, { auth: { persistSession: false } });
const run = Date.now().toString(36);

async function person(name) {
  const email = `${name}+${run}@example.com`;
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  const c = createClient(URL, KEY, { auth: { persistSession: false } });
  const v = await c.auth.verifyOtp({ email, token: data.properties.email_otp, type: "email" });
  if (v.error) throw v.error;
  return c;
}
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data; };

// Couple A: Asha and Bilal, with a shared and a private expense.
const asha = await person("asha");
const bilal = await person("bilal");
const coupleA = must(await asha.rpc("create_couple", { p: { me: { display_name: "Asha" }, partner: { display_name: "Bilal" }, split: { mode: "equal" } } }), "create A");
must(await asha.rpc("set_personal_space", { p_couple: coupleA, p_enabled: true }), "personal space");
const inv = must(await asha.rpc("create_invite", { p_couple: coupleA }), "invite");
const joined = must(await bilal.rpc("accept_invite", { p_token: inv.token, p_profile: { display_name: "Bilal" } }), "join");
if (!joined.ok) throw new Error("join failed " + JSON.stringify(joined));
const [{ data: aMembers }, { data: cats }] = await Promise.all([
  asha.from("members").select("id, slot").eq("couple_id", coupleA).order("slot"),
  asha.from("categories").select("id").eq("couple_id", coupleA).limit(1),
]);
const [ashaM, bilalM] = aMembers.map((m) => m.id);
const shared = must(await asha.rpc("save_expense", { p: { couple_id: coupleA, client_id: randomUUID(), amount_minor: 120000, title: "Groceries A", category_id: cats[0].id, paid_by: ashaM } }), "shared");
const secret = must(await asha.rpc("save_expense", { p: { couple_id: coupleA, client_id: randomUUID(), amount_minor: 99900, title: "Gift for Bilal", category_id: cats[0].id, paid_by: ashaM, scope: "personal", is_private: true } }), "private");
must(await asha.rpc("record_settlement", { p: { couple_id: coupleA, client_id: randomUUID(), from_member_id: bilalM, to_member_id: ashaM, amount_minor: 60000, method: "upi" } }), "settle");
must(await asha.rpc("set_budget", { p: { couple_id: coupleA, amount_minor: 5000000 } }), "budget");
ok("couple A set up with a shared expense, a private one, a payment and a budget");

// Couple C: Chen, a stranger with a couple of their own.
const chen = await person("chen");
must(await chen.rpc("create_couple", { p: { me: { display_name: "Chen" }, partner: { display_name: "Dana" }, split: { mode: "equal" } } }), "create C");
const anon = createClient(URL, KEY, { auth: { persistSession: false } });

const tables = ["couples", "members", "split_rules", "invites", "categories", "expenses", "expense_shares", "settlements",
  "budgets", "goals", "goal_contributions", "recurring_rules", "activity", "activity_reads", "subscriptions", "entitlement_grants"];
for (const [who, c] of [["Chen (other couple)", chen], ["not signed in", anon]]) {
  let leaks = 0;
  for (const t of tables) {
    const col = t === "couples" ? "id" : t === "activity_reads" ? "member_id" : "couple_id";
    const val = t === "activity_reads" ? ashaM : coupleA;
    const { data } = await c.from(t).select("*").eq(col, val);
    if (data?.length) { leaks++; fail(`${who} read ${data.length} row(s) of couple A from ${t}`); }
  }
  const { data: bal } = await c.from("member_balances").select("*").eq("couple_id", coupleA);
  if (bal?.length) { leaks++; fail(`${who} read couple A's balance`); }
  const { data: prof } = await c.from("profiles").select("*").in("id", [(await asha.auth.getUser()).data.user.id]);
  if (prof?.length) { leaks++; fail(`${who} read Asha's profile`); }
  if (!leaks) ok(`${who}: 0 rows of couple A from all ${tables.length + 2} tables and views`);

  const writes = [
    ["save_expense", { p: { couple_id: coupleA, client_id: randomUUID(), amount_minor: 100, paid_by: ashaM } }],
    ["save_expense", { p: { id: shared.id, version: shared.version, couple_id: coupleA, client_id: shared.client_id, amount_minor: 1 } }],
    ["delete_expense", { p_id: shared.id }],
    ["restore_expense", { p_id: shared.id }],
    ["record_settlement", { p: { couple_id: coupleA, client_id: randomUUID(), from_member_id: ashaM, to_member_id: bilalM, amount_minor: 100, method: "cash" } }],
    ["set_budget", { p: { couple_id: coupleA, amount_minor: 100 } }],
    ["set_split_rule", { p: { couple_id: coupleA, mode: "custom", slot1_bps: 9000 } }],
    ["update_couple", { p: { couple_id: coupleA, name: "hacked" } }],
    ["update_member", { p: { member_id: ashaM, display_name: "hacked" } }],
    ["create_invite", { p_couple: coupleA }],
    ["unlink_couple", { p_couple: coupleA }],
    ["insights_month", { p_couple: coupleA, p_month: new Date().toISOString().slice(0, 8) + "01", p_view: "us" }],
    ["couple_features", { p_couple: coupleA }],
  ];
  let opened = 0;
  for (const [fn, args] of writes) {
    const { error } = await c.rpc(fn, args);
    if (!error) { opened++; fail(`${who} could call ${fn} on couple A`); }
  }
  const { data: listed } = await c.rpc("list_expenses", { p: { couple_id: coupleA } });
  if (listed?.length) { opened++; fail(`${who} listed couple A's expenses`); }
  if (!opened) ok(`${who}: all ${writes.length + 1} functions refused or returned nothing for couple A`);
}

// Nothing changed in couple A.
const { data: after } = await asha.from("expenses").select("amount_minor, deleted_at").eq("id", shared.id).single();
const { data: coupleRow } = await asha.from("couples").select("name, status").eq("id", coupleA).single();
if (after.amount_minor === 120000 && !after.deleted_at && coupleRow.status === "active" && coupleRow.name !== "hacked") ok("couple A's data is unchanged");
else fail("couple A changed: " + JSON.stringify({ after, coupleRow }));

// The partner can't see the private expense, but sees the shared one.
const { data: bilalSees } = await bilal.from("expenses").select("id").eq("couple_id", coupleA);
const ids = bilalSees.map((e) => e.id);
if (ids.includes(shared.id) && !ids.includes(secret.id)) ok("Bilal sees the shared expense, not Asha's private gift");
else fail("private expense visibility wrong: " + JSON.stringify(ids));
const { data: bilalActs } = await bilal.from("activity").select("diff").eq("couple_id", coupleA);
if (JSON.stringify(bilalActs).includes("Gift for Bilal")) fail("the private expense leaked through activity"); else ok("the private expense isn't in Bilal's activity either");
const { error: privEdit } = await bilal.rpc("delete_expense", { p_id: secret.id });
if (privEdit) ok("Bilal can't delete Asha's private expense"); else fail("Bilal deleted a private expense");

// Realtime: Chen can't join couple A's private channel; Bilal can.
async function joinChannel(c, topic) {
  await c.realtime.setAuth();
  return new Promise((resolve) => {
    const ch = c.channel(topic, { config: { private: true } });
    const t = setTimeout(() => resolve("TIMED_OUT"), 8000);
    ch.subscribe((status) => {
      if (status === "SUBSCRIBED" || status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        clearTimeout(t);
        resolve(status);
        c.removeChannel(ch);
      }
    });
  });
}
const chenRt = await joinChannel(chen, `couple:${coupleA}`);
const bilalRt = await joinChannel(bilal, `couple:${coupleA}`);
if (chenRt !== "SUBSCRIBED") ok(`Chen can't listen to couple A's live channel (${chenRt})`); else fail("Chen subscribed to couple A's channel");
if (bilalRt === "SUBSCRIBED") ok("Bilal can listen to his own couple's channel"); else fail(`Bilal couldn't subscribe (${bilalRt})`);

console.log(failed ? `${failed} failure(s)` : "isolation: all checks passed");
process.exit(failed ? 1 : 0);
