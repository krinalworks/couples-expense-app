// Shared test setup. Every test:
//  - fails on a console error, an uncaught page error, or any 5xx response
//  - can make a fresh couple straight in the database (fast), and open a
//    signed-in phone for either partner (real Supabase session cookies)
//  - can run an axe accessibility scan of the current screen
// Needs local Supabase only: it creates users with the secret key.

import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Browser, type Page } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const SECRET = process.env.SUPABASE_SECRET_KEY!;
if (!URL || !KEY || !SECRET) throw new Error("Load .env.local first: set -a; . ./.env.local; set +a");
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(URL)) throw new Error("These tests create users: local Supabase only.");

export const MAIL = "http://127.0.0.1:54324";
export const admin = createClient(URL, SECRET, { auth: { persistSession: false } });
const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
let n = 0;
export const emailFor = (name: string) => `${name.toLowerCase()}+${run}-${n++}@example.com`;

export interface Person {
  email: string;
  userId: string;
  sb: SupabaseClient;              // acts as this person (RLS applies)
  cookies: { name: string; value: string }[];
  memberId?: string;
}

/** A signed-in person, with the exact cookies @supabase/ssr would set in the browser. */
export async function person(name: string): Promise<Person> {
  const email = emailFor(name);
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw error;
  let jar: { name: string; value: string }[] = [];
  const ssr = createServerClient(URL, KEY, { cookies: { getAll: () => jar, setAll: (l) => { jar = l.map(({ name, value }) => ({ name, value })); } } });
  const v = await ssr.auth.verifyOtp({ email, token: data.properties.email_otp, type: "email" });
  if (v.error || !v.data.session) throw v.error ?? new Error("no session");
  const sb = createClient(URL, KEY, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${v.data.session.access_token}` } } });
  return { email, userId: v.data.user!.id, sb, cookies: jar };
}

export interface Couple {
  id: string;
  a: Person & { memberId: string };
  b: Person & { memberId: string };
  cat: (key: string) => string;
  add: (who: Person, amountRupees: number, opts?: Record<string, unknown>) => Promise<{ id: string; version: number }>;
}

/** A couple made in the database: a and b, both joined. Names default to Priya and Aarav. */
export async function couple(names: [string, string] = ["Priya", "Aarav"], opts: { joined?: boolean; personalSpace?: boolean } = {}): Promise<Couple> {
  const a = await person(names[0]);
  const id = must(await a.sb.rpc("create_couple", { p: { me: { display_name: names[0], colour: "teal" }, partner: { display_name: names[1], colour: "coral" }, split: { mode: "equal" } } }));
  const b = await person(names[1]);
  if (opts.joined !== false) {
    const inv = must(await a.sb.rpc("create_invite", { p_couple: id }));
    const r = must(await b.sb.rpc("accept_invite", { p_token: inv.token, p_profile: { display_name: names[1] } }));
    if (!r.ok) throw new Error("join failed: " + JSON.stringify(r));
  }
  if (opts.personalSpace) must(await a.sb.rpc("set_personal_space", { p_couple: id, p_enabled: true }));
  const { data: ms } = await admin.from("members").select("id, slot").eq("couple_id", id).order("slot");
  const { data: cats } = await admin.from("categories").select("id, template_key").eq("couple_id", id);
  const cat = (key: string) => cats!.find((c) => c.template_key === key)!.id;
  const A = { ...a, memberId: ms![0].id };
  const B = { ...b, memberId: ms![1].id };
  const add: Couple["add"] = async (who, rupees, o = {}) =>
    must(await who.sb.rpc("save_expense", { p: { couple_id: id, client_id: randomUUID(), amount_minor: Math.round(rupees * 100), category_id: cat("groceries"), paid_by: (who as Person).memberId, ...o } }));
  return { id, a: A, b: B, cat, add };
}

export function must<T>(r: { data: T; error: unknown }): T {
  if (r.error) throw new Error(JSON.stringify(r.error));
  return r.data;
}

/** A phone (browser context) signed in as this person. */
export async function phoneFor(browser: Browser, p: Person, baseURL: string, watch?: (pg: Page) => void) {
  const ctx = await browser.newContext({ baseURL, viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, timezoneId: "Asia/Kolkata", locale: "en-IN" });
  const host = new globalThis.URL(baseURL).hostname;
  await ctx.addCookies(p.cookies.map((c) => ({ ...c, domain: host, path: "/", sameSite: "Lax" as const })));
  const page = await ctx.newPage();
  watch?.(page);
  return page;
}

/** Wait for the 6-digit code in the local mailbox. */
export async function codeFor(email: string, after: number) {
  for (let i = 0; i < 60; i++) {
    const r = await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`).then((r) => r.json());
    const m = (r.messages ?? []).find((x: { Created: string }) => new Date(x.Created).getTime() >= after - 1000);
    if (m) {
      const full = await fetch(`${MAIL}/api/v1/message/${m.ID}`).then((r) => r.json());
      return (full.Text as string).match(/\b(\d{6})\b/)![1];
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("no email for " + email);
}

/** Only what's on screen: Next keeps the previous screen mounted but hidden. */
export const visible = (page: Page, text: string | RegExp, exact?: boolean) => page.getByText(text, { exact }).filter({ visible: true }).first();

export async function axe(page: Page) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await new AxeBuilder({ page: page as any }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  return r.violations.map((v) => `${v.impact} ${v.id}: ${v.nodes.slice(0, 2).map((x) => x.target.join(" ")).join(" | ")}`);
}

type Problems = string[];
export const test = base.extend<{ problems: Problems; watch: (p: Page) => void }>({
  problems: async ({}, use) => { await use([]); },
  watch: async ({ problems }, use) => {
    await use((p: Page) => {
      p.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
      p.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) problems.push(`console: ${m.text()}`); });
      p.on("response", (r) => { if (r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url()}`); });
    });
  },
  page: async ({ page, watch }, use) => { watch(page); await use(page); },
});
test.afterEach(async ({ problems }) => {
  expect(problems, "console errors, page errors or 5xx responses").toEqual([]);
});
export { expect };

/** Type an amount on the add screen's keypad. */
export async function keypad(page: Page, digits: string) {
  await page.getByLabel("Amount in rupees").waitFor();
  for (const k of digits) await page.getByRole("button", { name: k === "." ? /decimal|point|\./i : k, exact: k !== "." }).click();
}
