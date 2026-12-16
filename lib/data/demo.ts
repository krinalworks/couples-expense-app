// The demo data layer: everything lives in this browser's localStorage, and
// open tabs hear each other's changes through a BroadcastChannel. Each tab
// has its own signed-in person (sessionStorage), so two tabs side by side
// behave like two phones. replica-backend swaps this for Supabase behind the
// same functions.

import { addDays, addMonths, daysIn, monthOf, today } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { PartnerColour } from "@/lib/partners";
import { checkQuiet } from "@/lib/notify";
import { checkPeriod } from "@/lib/period";
import { blobToDataUrl } from "@/lib/photo";
import { checkRecurring, firstIndexFrom, recurrenceDate } from "@/lib/recurrence";
import { bpsFromIncomes, computeShares } from "./split";
import {
  DataError, type Activity, type ClosedCouple, type ActivityType, type Balance, type Budget, type Category, type Couple, type Expense,
  type ExpenseInput, type Gender, type Id, type Invite, type InvitePreview, type ListFilters, type Member, type MonthInsights,
  type NotificationPrefs, type PlanInfo, type PushKeys, type RecurringInput, type RecurringRule, type Session, type SettleMethod, type Settlement, type SettlePeriod, type SplitMode, type SplitRule,
} from "./types";

/* ------------------------------------------------------------------ storage */

interface Db {
  users: { id: Id; email: string }[];
  couples: { id: Id; name: string | null; createdAt: string; personalSpace: boolean; unlinkedAt: string | null; settlePeriod?: SettlePeriod; periodAnchor?: string | null }[];
  members: Member[];
  splitRules: (SplitRule & { coupleId: Id })[];
  categories: (Category & { coupleId: Id })[];
  expenses: Expense[];
  settlements: (Settlement & { coupleId: Id })[];
  activity: (Activity & { coupleId: Id; onlyFor: Id | null })[];
  invites: { coupleId: Id; code: string; token: string; expiresAt: string; revoked: boolean; usedAt: string | null }[];
  budgets: { coupleId: Id; categoryId: Id | null; amountMinor: number }[];
  prefs: Record<Id, NotificationPrefs>; // userId ->
  recurring: (RecurringRule & { coupleId: Id; nextIndex: number; deletedAt: string | null })[];
  reads: Record<Id, string>; // userId -> last read activity time
}

const KEY = "couples-demo-db-v1";
const empty = (): Db => ({
  users: [], couples: [], members: [], splitRules: [], categories: [], expenses: [], settlements: [],
  activity: [], invites: [], budgets: [], recurring: [], prefs: {}, reads: {},
});

const browser = typeof window !== "undefined";
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();

function load(): Db {
  if (!browser) return empty();
  try {
    return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return empty();
  }
}
function save(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
  channel?.postMessage("changed");
  listeners.forEach((l) => l());
}
function initChannel() {
  if (!browser || channel) return;
  channel = new BroadcastChannel("couples-demo");
  channel.onmessage = () => listeners.forEach((l) => l());
  window.addEventListener("storage", (e) => e.key === KEY && listeners.forEach((l) => l()));
}

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const wait = (ms = 120) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ session */

const SESSION = "couples-demo-session";
function session(): Session | null {
  if (!browser) return null;
  const raw = sessionStorage.getItem(SESSION);
  return raw ? JSON.parse(raw) : null;
}
function requireSession(): Session {
  const s = session();
  if (!s) throw new DataError(401, "Please sign in again.");
  return s;
}
function ctx(db: Db) {
  const s = requireSession();
  const me = db.members.find((m) => m.userId === s.userId && !db.couples.find((c) => c.id === m.coupleId)?.unlinkedAt);
  if (!me) throw new DataError(403, "You're not in a couple yet.");
  const partner = db.members.find((m) => m.coupleId === me.coupleId && m.id !== me.id)!;
  return { s, me, partner, coupleId: me.coupleId };
}

/* ------------------------------------------------------------------ helpers */

// The same split as public.plan_features.
const FREE = ["logging", "balance", "settle", "search", "monthly_insights", "budget_overall", "budget_alerts", "personal_space"];
const PREMIUM = ["yearly_insights", "category_budgets", "goals", "recurring", "export", "multi_currency", "receipts"];

function publicRule(r: Db["recurring"][number]): RecurringRule {
  return {
    id: r.id, title: r.title, amountMinor: r.amountMinor, categoryId: r.categoryId, paidBy: r.paidBy, scope: r.scope,
    isPrivate: r.isPrivate, frequency: r.frequency, anchorOn: r.anchorOn, nextDueOn: r.nextDueOn, endOn: r.endOn,
    remindDaysBefore: r.remindDaysBefore, autoPost: r.autoPost, paused: r.paused, createdAt: r.createdAt,
  };
}

/** What the database's 15-minute job does: add every repeating cost that has come due. */
function postDue(db: Db, coupleId: Id) {
  const t = today();
  let changed = false;
  const [m1, m2] = slots(db, coupleId);
  for (const r of db.recurring) {
    if (r.coupleId !== coupleId || r.paused || r.deletedAt) continue;
    while (r.nextDueOn <= t && (!r.endOn || r.nextDueOn <= r.endOn)) {
      const due = r.nextDueOn;
      if (r.autoPost) {
        const ts = now();
        const kind = r.scope === "personal" ? "none" : "rule";
        db.expenses.push({
          id: uuid(), clientId: `${r.id}:${due}`, coupleId, amountMinor: r.amountMinor, currency: "INR", title: r.title, note: null,
          categoryId: r.categoryId, spentOn: due, paidBy: r.paidBy, scope: r.scope, ownerMemberId: r.scope === "personal" ? r.paidBy : null,
          isPrivate: r.isPrivate, splitKind: kind, splitParams: null,
          shares: r.scope === "personal" ? [] : computeShares(r.amountMinor, r.paidBy, m1.id, m2.id, kind, null, ruleOn(db, coupleId, due)),
          version: 1, createdBy: null, updatedBy: null, createdAt: ts, updatedAt: ts, deletedAt: null, recurringRuleId: r.id,
        });
        log(db, coupleId, "expense_added", null, null, `Added automatically: ${r.title || catName(db, r.categoryId)}, ${formatMoney(r.amountMinor)}`);
      } else {
        log(db, coupleId, "bill_due", null, r.id, `${r.title || catName(db, r.categoryId)} is due today, ${formatMoney(r.amountMinor)}`, "Add it when it's paid. It wasn't added automatically.");
      }
      r.nextIndex += 1;
      r.nextDueOn = recurrenceDate(r.anchorOn, r.frequency, r.nextIndex);
      changed = true;
    }
  }
  if (changed) save(db);
}

function ruleOn(db: Db, coupleId: Id, on: string): SplitRule {
  const rules = db.splitRules.filter((r) => r.coupleId === coupleId && r.effectiveFrom <= on).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return rules[0] ?? db.splitRules.filter((r) => r.coupleId === coupleId).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))[0];
}
function slots(db: Db, coupleId: Id): [Member, Member] {
  const ms = db.members.filter((m) => m.coupleId === coupleId).sort((a, b) => a.slot - b.slot);
  return [ms[0], ms[1]];
}
function visible(e: Expense, meId: Id) {
  return !e.isPrivate || e.ownerMemberId === meId;
}
function log(db: Db, coupleId: Id, type: ActivityType, actor: Id | null, entityId: Id | null, summary: string, detail?: string, onlyFor: Id | null = null) {
  db.activity.push({ id: uuid(), coupleId, type, actorMember: actor, entityId, summary, detail, createdAt: now(), onlyFor });
}
function nameOf(db: Db, id: Id) {
  return db.members.find((m) => m.id === id)?.name ?? "Someone";
}
function catName(db: Db, id: Id) {
  return db.categories.find((c) => c.id === id)?.name ?? "Other";
}
function describe(db: Db, e: Expense) {
  return `${e.title || catName(db, e.categoryId)}, ${formatMoney(e.amountMinor)}`;
}

const TEMPLATES: [string, string, string, string, Category["kind"]][] = [
  ["groceries", "Groceries", "basket", "green", "variable"], ["rent", "Rent", "home", "indigo", "fixed"],
  ["utilities", "Electricity & water", "bolt", "amber", "fixed"], ["internet_phone", "Internet & phone", "wifi", "sky", "fixed"],
  ["household_help", "Household help", "hand", "teal", "fixed"], ["household", "Household supplies", "spray", "lime", "variable"],
  ["home_upkeep", "Home upkeep", "wrench", "stone", "variable"], ["eating_out", "Eating out", "utensils", "orange", "extra"],
  ["food_delivery", "Food delivery", "bike", "red", "extra"], ["coffee_snacks", "Coffee & snacks", "coffee", "brown", "extra"],
  ["fuel", "Fuel", "fuel", "slate", "variable"], ["cabs", "Cabs & autos", "car", "yellow", "variable"],
  ["transit", "Metro & bus", "train", "blue", "variable"], ["vehicle", "Vehicle", "gauge", "zinc", "variable"],
  ["health", "Health & medicine", "pill", "rose", "variable"], ["fitness", "Fitness", "dumbbell", "emerald", "fixed"],
  ["personal_care", "Personal care", "sparkles", "pink", "variable"], ["shopping", "Shopping", "bag", "purple", "extra"],
  ["clothing", "Clothing", "shirt", "violet", "extra"], ["entertainment", "Entertainment", "ticket", "fuchsia", "extra"],
  ["subscriptions", "Subscriptions", "repeat", "cyan", "fixed"], ["travel", "Travel", "plane", "sky", "extra"],
  ["gifts", "Gifts", "gift", "rose", "extra"], ["emi_loans", "EMI & loans", "landmark", "indigo", "fixed"],
  ["insurance", "Insurance", "shield", "teal", "fixed"], ["kids", "Kids", "baby", "amber", "variable"],
  ["pets", "Pets", "paw", "orange", "variable"], ["education", "Education", "book", "blue", "variable"],
  ["donations", "Donations", "heart", "red", "extra"], ["other", "Other", "circle", "gray", "variable"],
];

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O, 1/I/L
const makeCode = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");

function coupleView(db: Db, coupleId: Id): Couple {
  const c = db.couples.find((x) => x.id === coupleId)!;
  return { id: c.id, name: c.name, currency: "INR", createdAt: c.createdAt, personalSpace: c.personalSpace, settlePeriod: c.settlePeriod ?? "monthly", periodAnchor: c.periodAnchor ?? null, members: slots(db, coupleId), splitRule: ruleOn(db, coupleId, today()) };
}

/* --------------------------------------------------------------------- API */

export interface NewPerson { name: string; colour: PartnerColour; gender?: Gender }
export interface NewSplit { mode: SplitMode; slot1Bps?: number; slot1IncomeMinor?: number; slot2IncomeMinor?: number }

function ruleFrom(split: NewSplit, from: string): SplitRule {
  const bps = split.mode === "equal" || split.mode === "tracking_only" ? 5000
    : split.mode === "income" ? bpsFromIncomes(split.slot1IncomeMinor ?? 0, split.slot2IncomeMinor ?? 0)
    : Math.max(0, Math.min(10000, split.slot1Bps ?? 5000));
  return { effectiveFrom: from, mode: split.mode, slot1Bps: bps, slot1IncomeMinor: split.slot1IncomeMinor, slot2IncomeMinor: split.slot2IncomeMinor };
}

export const demo = {
  isDemo: true as boolean,
  isReady: () => true,

  subscribe(fn: () => void) {
    initChannel();
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },

  /* ---- auth (Supabase: signInWithOtp / verifyOtp) ---- */
  async sendCode(email: string) {
    await wait(400);
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new DataError(400, "Enter a full email address, like name@example.com.");
    sessionStorage.setItem("couples-demo-pending", e);
  },
  pendingEmail(): string | null {
    return browser ? sessionStorage.getItem("couples-demo-pending") : null;
  },
  async verifyCode(email: string, code: string): Promise<Session> {
    await wait(400);
    if (code !== "123456") throw new DataError(400, "That code didn't match. Check the latest email, or send a new code.");
    const db = load();
    const e = email.trim().toLowerCase();
    let u = db.users.find((x) => x.email === e);
    if (!u) {
      u = { id: uuid(), email: e };
      db.users.push(u);
      save(db);
    }
    const s = { userId: u.id, email: e };
    sessionStorage.setItem(SESSION, JSON.stringify(s));
    sessionStorage.removeItem("couples-demo-pending");
    listeners.forEach((l) => l());
    return s;
  },
  getSession: session,
  async signOut(_everywhere = false) {
    void _everywhere;
    sessionStorage.removeItem(SESSION);
    listeners.forEach((l) => l());
  },

  /* ---- couple ---- */
  async myCouple(): Promise<{ couple: Couple; me: Member; partner: Member } | null> {
    const s = session();
    if (!s) return null;
    const db = load();
    const me = db.members.find((m) => m.userId === s.userId && !db.couples.find((c) => c.id === m.coupleId)?.unlinkedAt);
    if (!me) return null;
    const couple = coupleView(db, me.coupleId);
    const partner = couple.members.find((m) => m.id !== me.id)!;
    return { couple, me, partner };
  },

  async createCouple(input: { name?: string | null; me: NewPerson; partner: NewPerson; split: NewSplit }): Promise<Id> {
    await wait();
    const s = requireSession();
    const db = load();
    if (db.members.some((m) => m.userId === s.userId && !db.couples.find((c) => c.id === m.coupleId)?.unlinkedAt)) {
      throw new DataError(409, "You're already in a couple.");
    }
    const id = uuid();
    const t = now();
    db.couples.push({ id, name: input.name ?? null, createdAt: t, personalSpace: false, unlinkedAt: null });
    db.members.push(
      { id: uuid(), coupleId: id, userId: s.userId, slot: 1, name: input.me.name.trim(), colour: input.me.colour, gender: input.me.gender, joinedAt: t },
      { id: uuid(), coupleId: id, userId: null, slot: 2, name: input.partner.name.trim(), colour: input.partner.colour, gender: input.partner.gender, joinedAt: null },
    );
    db.splitRules.push({ coupleId: id, ...ruleFrom(input.split, "2000-01-01") });
    TEMPLATES.forEach(([key, name, icon, colour, kind], i) =>
      db.categories.push({ coupleId: id, id: uuid(), key, name, icon, colour, kind, position: i, archived: false }));
    save(db);
    return id;
  },

  async setMemberPhoto(memberId: Id, photo: Blob | null) {
    const url = photo ? await blobToDataUrl(photo) : undefined;
    await demo.updateMember(memberId, { photo: url });
  },

  async updateMember(id: Id, f: Partial<Pick<Member, "name" | "colour" | "gender" | "photo">>) {
    await wait();
    const db = load();
    const { coupleId } = ctx(db);
    const m = db.members.find((x) => x.id === id && x.coupleId === coupleId);
    if (!m) throw new DataError(404, "Not found.");
    if (f.name !== undefined) {
      const n = f.name.trim();
      if (n.length < 1 || n.length > 40) throw new DataError(400, "Names are 1 to 40 characters.");
      m.name = n;
    }
    if (f.colour) m.colour = f.colour;
    if (f.gender !== undefined) m.gender = f.gender;
    if ("photo" in f) m.photo = f.photo;
    save(db);
  },

  async setSplitRule(split: NewSplit) {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const from = today();
    db.splitRules = db.splitRules.filter((r) => !(r.coupleId === coupleId && r.effectiveFrom === from));
    const rule = ruleFrom(split, from);
    db.splitRules.push({ coupleId, ...rule });
    const [m1, m2] = slots(db, coupleId);
    const text = rule.mode === "tracking_only" ? "tracking only" : `${m1.name} ${rule.slot1Bps / 100}% · ${m2.name} ${(10000 - rule.slot1Bps) / 100}%`;
    log(db, coupleId, "split_changed", me.id, null, `${me.name} changed the split to ${text}`, "Applies from today. Past expenses stay as they were.");
    save(db);
  },

  async updateCouple(f: { name?: string | null; personalSpace?: boolean; settlePeriod?: SettlePeriod; periodAnchor?: string | null }) {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const c = db.couples.find((x) => x.id === coupleId)!;
    if (f.settlePeriod !== undefined) {
      checkPeriod(f.settlePeriod, f.periodAnchor);
      c.settlePeriod = f.settlePeriod;
      c.periodAnchor = f.settlePeriod === "biweekly" ? f.periodAnchor ?? null : null;
    }
    if (f.name !== undefined) {
      const n = f.name?.trim() || null;
      if (n && n.length > 40) throw new DataError(400, "Keep the name under 40 characters.");
      c.name = n;
    }
    if (f.personalSpace !== undefined && f.personalSpace !== c.personalSpace) {
      c.personalSpace = f.personalSpace;
      log(db, coupleId, "split_changed", me.id, null, `${me.name} turned ${f.personalSpace ? "on" : "off"} private expenses`,
        f.personalSpace ? "Each of you can now keep some personal expenses to yourself." : "Expenses already private stay private.");
    }
    save(db);
  },

  /* ---- invites ---- */
  async createInvite(): Promise<Invite> {
    await wait();
    const db = load();
    const { coupleId, partner } = ctx(db);
    if (partner.userId) throw new DataError(409, `${partner.name} has already joined.`);
    db.invites.forEach((i) => { if (i.coupleId === coupleId && !i.usedAt) i.revoked = true; });
    const inv = { coupleId, code: makeCode(), token: uuid().replace(/-/g, ""), expiresAt: new Date(Date.now() + 7 * 864e5).toISOString(), revoked: false, usedAt: null };
    db.invites.push(inv);
    save(db);
    return { code: inv.code, token: inv.token, expiresAt: inv.expiresAt };
  },
  async currentInvite(): Promise<Invite | null> {
    const db = load();
    const { coupleId } = ctx(db);
    const i = db.invites.filter((x) => x.coupleId === coupleId && !x.revoked && !x.usedAt).at(-1);
    return i ? { code: i.code, token: i.token, expiresAt: i.expiresAt } : null;
  },
  async revokeInvite() {
    const db = load();
    const { coupleId } = ctx(db);
    db.invites.forEach((i) => { if (i.coupleId === coupleId) i.revoked = true; });
    save(db);
  },
  async previewInvite(tokenOrCode: string): Promise<InvitePreview | null> {
    await wait();
    const db = load();
    const k = tokenOrCode.trim().toUpperCase().replace(/\s/g, "");
    const inv = db.invites.find((i) => !i.revoked && !i.usedAt && (i.token.toUpperCase() === k || i.code === k));
    if (!inv) return null;
    const [m1, m2] = slots(db, inv.coupleId);
    return { inviterName: m1.name, inviterColour: m1.colour, placeholderName: m2.name, placeholderColour: m2.colour, expired: inv.expiresAt < now() };
  },
  async acceptInvite(tokenOrCode: string, profile?: Partial<NewPerson>): Promise<{ ok: true } | { ok: false; reason: "invalid" | "expired" | "already_in_couple" | "own_invite" | "too_many_attempts" }> {
    await wait(300);
    const s = requireSession();
    const db = load();
    const k = tokenOrCode.trim().toUpperCase().replace(/\s/g, "");
    const inv = db.invites.find((i) => !i.revoked && !i.usedAt && (i.token.toUpperCase() === k || i.code === k));
    if (!inv) return { ok: false, reason: "invalid" };
    if (inv.expiresAt < now()) return { ok: false, reason: "expired" };
    const mine = db.members.find((m) => m.userId === s.userId && !db.couples.find((c) => c.id === m.coupleId)?.unlinkedAt);
    if (mine) return { ok: false, reason: mine.coupleId === inv.coupleId ? "own_invite" : "already_in_couple" };
    const [, m2] = slots(db, inv.coupleId);
    m2.userId = s.userId;
    m2.joinedAt = now();
    if (profile?.name) m2.name = profile.name.trim();
    if (profile?.colour) m2.colour = profile.colour;
    if (profile?.gender) m2.gender = profile.gender;
    inv.usedAt = now();
    log(db, inv.coupleId, "partner_joined", m2.id, null, `${m2.name} joined`, "You're both in. Everything you add now shows up for both of you.");
    save(db);
    return { ok: true };
  },

  /* ---- categories ---- */
  async listCategories(): Promise<Category[]> {
    const db = load();
    const { coupleId } = ctx(db);
    return db.categories.filter((c) => c.coupleId === coupleId).sort((a, b) => a.position - b.position);
  },

  /* ---- expenses ---- */
  async saveExpense(input: ExpenseInput): Promise<Expense> {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const [m1, m2] = slots(db, coupleId);
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    if (input.amountMinor > 10_000_000_000) throw new DataError(400, "That amount is too large.");
    if (![m1.id, m2.id].includes(input.paidBy)) throw new DataError(400, "Pick who paid.");
    if (!db.categories.some((c) => c.id === input.categoryId && c.coupleId === coupleId)) throw new DataError(400, "Pick a category.");
    const title = input.title?.trim() || null;
    if (title && title.length > 80) throw new DataError(400, "Keep the name under 80 characters.");
    const scope = input.scope ?? "shared";
    const kind = scope === "personal" ? "none" : input.splitKind ?? "rule";
    const spentOn = input.spentOn ?? today();
    const t = now();

    const existingByClient = db.expenses.find((e) => e.coupleId === coupleId && e.clientId === input.clientId);
    if (!input.id && existingByClient) return existingByClient; // replay of the same save

    let shares;
    try {
      shares = scope === "personal" ? [] : computeShares(input.amountMinor, input.paidBy, m1.id, m2.id, kind, input.splitParams ?? null, ruleOn(db, coupleId, spentOn));
    } catch (err) {
      throw new DataError(400, (err as Error).message);
    }

    if (input.id) {
      const e = db.expenses.find((x) => x.id === input.id && x.coupleId === coupleId);
      if (!e || !visible(e, me.id)) throw new DataError(404, "This expense was deleted or isn't yours to see.");
      if (input.version !== undefined && input.version !== e.version) {
        throw new DataError(409, `${nameOf(db, e.updatedBy ?? "")} changed this a moment ago. Review the latest version.`);
      }
      const before = describe(db, e);
      Object.assign(e, {
        amountMinor: input.amountMinor, title, note: input.note?.trim() || null, categoryId: input.categoryId, spentOn,
        paidBy: input.paidBy, scope, ownerMemberId: scope === "personal" ? input.paidBy : null, isPrivate: scope === "personal" && !!input.isPrivate,
        splitKind: kind, splitParams: input.splitParams ?? null, shares, version: e.version + 1, updatedBy: me.id, updatedAt: t,
      });
      const after = describe(db, e);
      log(db, coupleId, "expense_edited", me.id, e.id, `${me.name} edited ${e.title || catName(db, e.categoryId)}`, before !== after ? `${before} → ${after}` : undefined, e.isPrivate ? me.id : null);
      save(db);
      return e;
    }

    const e: Expense = {
      id: uuid(), clientId: input.clientId, coupleId, amountMinor: input.amountMinor, currency: "INR", title, note: input.note?.trim() || null,
      categoryId: input.categoryId, spentOn, paidBy: input.paidBy, scope, ownerMemberId: scope === "personal" ? input.paidBy : null,
      isPrivate: scope === "personal" && !!input.isPrivate, splitKind: kind, splitParams: input.splitParams ?? null, shares,
      version: 1, createdBy: me.id, updatedBy: me.id, createdAt: t, updatedAt: t, deletedAt: null,
    };
    db.expenses.push(e);
    log(db, coupleId, "expense_added", me.id, e.id, `${me.name} added ${describe(db, e)}`, undefined, e.isPrivate ? me.id : null);
    save(db);
    return e;
  },

  async getExpense(id: Id): Promise<Expense | null> {
    const db = load();
    const { coupleId, me } = ctx(db);
    const e = db.expenses.find((x) => x.id === id && x.coupleId === coupleId);
    return e && visible(e, me.id) ? e : null;
  },

  async deleteExpense(id: Id) {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const e = db.expenses.find((x) => x.id === id && x.coupleId === coupleId);
    if (!e || !visible(e, me.id)) throw new DataError(404, "Not found.");
    if (e.deletedAt) return e;
    e.deletedAt = now();
    e.version += 1;
    e.updatedBy = me.id;
    log(db, coupleId, "expense_deleted", me.id, e.id, `${me.name} deleted ${describe(db, e)}`, undefined, e.isPrivate ? me.id : null);
    save(db);
    return e;
  },

  async restoreExpense(id: Id) {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const e = db.expenses.find((x) => x.id === id && x.coupleId === coupleId);
    if (!e || !visible(e, me.id)) throw new DataError(404, "Not found.");
    if (!e.deletedAt) return e;
    e.deletedAt = null;
    e.version += 1;
    e.updatedBy = me.id;
    log(db, coupleId, "expense_restored", me.id, e.id, `${me.name} restored ${describe(db, e)}`, undefined, e.isPrivate ? me.id : null);
    save(db);
    return e;
  },

  async listExpenses(f: ListFilters = {}): Promise<Expense[]> {
    const db = load();
    const { coupleId, me } = ctx(db);
    postDue(db, coupleId);
    const q = f.q?.trim().toLowerCase();
    const qAmount = q && /^[\d,.]+$/.test(q) ? Math.round(parseFloat(q.replace(/,/g, "")) * 100) : null;
    return db.expenses
      .filter((e) => e.coupleId === coupleId && visible(e, me.id))
      .filter((e) => f.includeDeleted || !e.deletedAt)
      .filter((e) => !f.from || e.spentOn >= f.from)
      .filter((e) => !f.to || e.spentOn <= f.to)
      .filter((e) => !f.categories?.length || f.categories.includes(e.categoryId))
      .filter((e) => !f.paidBy || e.paidBy === f.paidBy)
      .filter((e) => !f.scope || f.scope === "all" || e.scope === f.scope)
      .filter((e) => !q || (qAmount !== null ? e.amountMinor === qAmount : [e.title, e.note, catName(db, e.categoryId)].some((t) => t?.toLowerCase().includes(q))))
      .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt))
      .slice(0, f.limit ?? 500);
  },

  /* ---- balance and settling ---- */
  async memberBalances(): Promise<Balance[]> {
    const db = load();
    const { coupleId } = ctx(db);
    const [m1, m2] = slots(db, coupleId);
    let n1 = 0;
    for (const e of db.expenses) {
      if (e.coupleId !== coupleId || e.deletedAt || e.scope !== "shared") continue;
      const s1 = e.shares.find((s) => s.memberId === m1.id);
      if (s1) n1 += s1.paidMinor - s1.owedMinor;
    }
    for (const s of db.settlements) {
      if (s.coupleId !== coupleId || s.deletedAt) continue;
      if (s.fromMember === m1.id) n1 += s.amountMinor; else n1 -= s.amountMinor;
    }
    return [{ memberId: m1.id, netMinor: n1 }, { memberId: m2.id, netMinor: -n1 }];
  },

  async recordSettlement(input: { clientId: Id; from: Id; to: Id; amountMinor: number; method: SettleMethod; settledOn?: string; note?: string }): Promise<Settlement> {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const dup = db.settlements.find((s) => s.coupleId === coupleId && s.clientId === input.clientId);
    if (dup) return dup;
    const [m1, m2] = slots(db, coupleId);
    const ids = [m1.id, m2.id];
    if (!ids.includes(input.from) || !ids.includes(input.to) || input.from === input.to) throw new DataError(400, "Pick who paid whom.");
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    const s = { coupleId, id: uuid(), clientId: input.clientId, fromMember: input.from, toMember: input.to, amountMinor: input.amountMinor, method: input.method, settledOn: input.settledOn ?? today(), note: input.note?.trim() || null, createdBy: me.id, createdAt: now(), deletedAt: null };
    db.settlements.push(s);
    log(db, coupleId, "settlement_added", me.id, s.id, `${nameOf(db, s.fromMember)} paid ${nameOf(db, s.toMember)} ${formatMoney(s.amountMinor)}`, `Recorded by ${me.name}`);
    save(db);
    return s;
  },
  async listSettlements(): Promise<Settlement[]> {
    const db = load();
    const { coupleId } = ctx(db);
    return db.settlements.filter((s) => s.coupleId === coupleId && !s.deletedAt).sort((a, b) => b.settledOn.localeCompare(a.settledOn) || b.createdAt.localeCompare(a.createdAt));
  },
  async deleteSettlement(id: Id) {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    const s = db.settlements.find((x) => x.id === id && x.coupleId === coupleId);
    if (!s) throw new DataError(404, "Not found.");
    s.deletedAt = now();
    log(db, coupleId, "settlement_deleted", me.id, s.id, `${me.name} removed a payment of ${formatMoney(s.amountMinor)}`);
    save(db);
  },

  /* ---- insights ---- */
  async insightsMonth(month: string, view: "us" | "me" = "us"): Promise<MonthInsights> {
    const db = load();
    const { coupleId, me } = ctx(db);
    const counted = (e: Expense) => e.coupleId === coupleId && !e.deletedAt && visible(e, me.id);
    const amountFor = (e: Expense) => (view === "us" ? (e.scope === "shared" ? e.amountMinor : 0)
      : e.scope === "personal" ? (e.ownerMemberId === me.id ? e.amountMinor : 0) : e.shares.find((s) => s.memberId === me.id)?.owedMinor ?? 0);
    const inMonth = (m: string) => db.expenses.filter((e) => counted(e) && monthOf(e.spentOn) === m && amountFor(e) > 0);
    const list = inMonth(month);
    const dim = daysIn(month);
    const t = today();
    const isCurrent = monthOf(t) === month;
    const lastDay = isCurrent ? Number(t.slice(8, 10)) : dim;
    const days = Array.from({ length: lastDay }, () => 0);
    const byPayer = new Map<Id, number>();
    const cats = new Map<Id, { minor: number; count: number }>();
    let total = 0;
    for (const e of list) {
      const a = amountFor(e);
      total += a;
      const d = Number(e.spentOn.slice(8, 10)) - 1;
      if (d < days.length) days[d] += a;
      if (view === "us") byPayer.set(e.paidBy, (byPayer.get(e.paidBy) ?? 0) + a);
      const c = cats.get(e.categoryId) ?? { minor: 0, count: 0 };
      cats.set(e.categoryId, { minor: c.minor + a, count: c.count + 1 });
    }
    const prev = addMonths(month, -1);
    const prevList = inMonth(prev);
    const sameDay = Math.min(lastDay, daysIn(prev));
    const lastMonthSameDayMinor = prevList.filter((e) => Number(e.spentOn.slice(8, 10)) <= sameDay).reduce((s, e) => s + amountFor(e), 0);
    const lastMonthTotalMinor = prevList.reduce((s, e) => s + amountFor(e), 0);
    // usual: average cumulative curve of up to 3 earlier months that have data
    const curves: number[][] = [];
    for (let i = 1; i <= 3; i++) {
      const m = addMonths(month, -i);
      const l = inMonth(m);
      if (!l.length) continue;
      const per = Array.from({ length: dim }, () => 0);
      for (const e of l) per[Math.min(Number(e.spentOn.slice(8, 10)), dim) - 1] += amountFor(e);
      let run = 0;
      curves.push(per.map((v) => (run += v)));
    }
    const usualCumulative = curves.length ? Array.from({ length: dim }, (_, i) => Math.round(curves.reduce((s, c) => s + c[i], 0) / curves.length)) : [];
    const [m1, m2] = slots(db, coupleId);
    const budget = view === "us" ? db.budgets.find((b) => b.coupleId === coupleId && b.categoryId === null)?.amountMinor ?? null : null;
    return {
      month, view, totalMinor: total, count: list.length, lastMonthSameDayMinor, lastMonthTotalMinor,
      byPayer: [m1, m2].map((m) => ({ memberId: m.id, minor: byPayer.get(m.id) ?? 0 })),
      categories: [...cats].map(([categoryId, v]) => ({ categoryId, ...v })).sort((a, b) => b.minor - a.minor),
      days, usualCumulative, budget, daysInMonth: dim, today: isCurrent ? lastDay : null,
    };
  },

  /* ---- budgets ---- */
  async listBudgets(): Promise<Budget[]> {
    const db = load();
    const { coupleId } = ctx(db);
    return db.budgets.filter((b) => b.coupleId === coupleId).map(({ categoryId, amountMinor }) => ({ categoryId, amountMinor }));
  },
  async setBudget(categoryId: Id | null, amountMinor: number) {
    await wait();
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    const db = load();
    const { coupleId, me } = ctx(db);
    db.budgets = db.budgets.filter((b) => !(b.coupleId === coupleId && b.categoryId === categoryId));
    db.budgets.push({ coupleId, categoryId, amountMinor });
    log(db, coupleId, "budget_set", me.id, categoryId, `${me.name} set the ${categoryId ? catName(db, categoryId) + " " : "monthly "}budget to ${formatMoney(amountMinor)}`);
    save(db);
  },
  async clearBudget(categoryId: Id | null) {
    const db = load();
    const { coupleId } = ctx(db);
    db.budgets = db.budgets.filter((b) => !(b.coupleId === coupleId && b.categoryId === categoryId));
    save(db);
  },

  /* ---- repeating costs ---- */
  async listRecurring(): Promise<RecurringRule[]> {
    const db = load();
    const { coupleId, me } = ctx(db);
    postDue(db, coupleId);
    return db.recurring
      .filter((r) => r.coupleId === coupleId && !r.deletedAt && (!r.isPrivate || r.paidBy === me.id))
      .sort((a, b) => a.nextDueOn.localeCompare(b.nextDueOn))
      .map(publicRule);
  },
  async saveRecurring(input: RecurringInput): Promise<RecurringRule> {
    await wait();
    checkRecurring(input);
    const db = load();
    const { coupleId, me } = ctx(db);
    if (!(await demo.features()).features.includes("recurring")) throw new DataError(402, "Repeating costs come with Premium.");
    const [m1, m2] = slots(db, coupleId);
    if (![m1.id, m2.id].includes(input.paidBy)) throw new DataError(400, "Pick who pays.");
    if (!db.categories.some((c) => c.id === input.categoryId && c.coupleId === coupleId)) throw new DataError(400, "Pick a category.");
    const n = firstIndexFrom(input.anchorOn, input.frequency, today(), input.skipFirst ? input.anchorOn : null);
    const fields = {
      title: input.title?.trim() || null, amountMinor: input.amountMinor, categoryId: input.categoryId, paidBy: input.paidBy,
      scope: input.scope, isPrivate: false, frequency: input.frequency, anchorOn: input.anchorOn,
      nextIndex: n, nextDueOn: recurrenceDate(input.anchorOn, input.frequency, n), endOn: input.endOn,
      remindDaysBefore: input.remindDaysBefore, autoPost: input.autoPost,
    };
    let rule = input.id ? db.recurring.find((r) => r.id === input.id && r.coupleId === coupleId && !r.deletedAt) : undefined;
    if (input.id && !rule) throw new DataError(404, "This repeating cost was deleted.");
    if (rule) Object.assign(rule, fields);
    else {
      rule = { id: uuid(), coupleId, paused: false, createdAt: now(), deletedAt: null, ...fields };
      db.recurring.push(rule);
    }
    void me;
    save(db);
    return publicRule(rule);
  },
  async setRecurringPaused(id: Id, paused: boolean) {
    const db = load();
    const { coupleId } = ctx(db);
    const r = db.recurring.find((x) => x.id === id && x.coupleId === coupleId && !x.deletedAt);
    if (!r) throw new DataError(404, "This repeating cost was deleted.");
    r.paused = paused;
    save(db);
  },
  async deleteRecurring(id: Id) {
    const db = load();
    const { coupleId } = ctx(db);
    const r = db.recurring.find((x) => x.id === id && x.coupleId === coupleId);
    if (r) r.deletedAt = now();
    save(db);
  },

  /* ---- notifications ---- */
  async notificationPrefs(): Promise<NotificationPrefs> {
    const db = load();
    const s = requireSession();
    return db.prefs[s.userId] ?? { partnerActivity: true, budgetAlerts: true, billReminders: true, weeklySummary: true, quietStart: null, quietEnd: null };
  },
  async setNotificationPrefs(p: NotificationPrefs) {
    checkQuiet(p);
    const db = load();
    db.prefs[requireSession().userId] = p;
    save(db);
  },
  // The demo has no server to send from, so it keeps nothing.
  async savePushSubscription(sub: PushKeys) { void sub; },
  async removePushSubscription(endpoint: string) { void endpoint; },

  /* ---- plan ---- */
  async features(): Promise<PlanInfo> {
    const db = load();
    const { coupleId } = ctx(db);
    const c = db.couples.find((x) => x.id === coupleId)!;
    const trialEnds = new Date(new Date(c.createdAt).getTime() + 14 * 864e5).toISOString();
    const premium = trialEnds > now();
    return { plan: premium ? "premium" : "free", features: premium ? [...FREE, ...PREMIUM] : FREE, trialEndsAt: premium ? trialEnds : null, subscription: null };
  },

  /* ---- activity ---- */
  async listActivity(): Promise<(Activity & { unread: boolean })[]> {
    const db = load();
    const { coupleId, me, s } = ctx(db);
    const readAt = db.reads[s.userId] ?? "";
    return db.activity
      .filter((a) => a.coupleId === coupleId && (!a.onlyFor || a.onlyFor === me.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 200)
      .map((a) => ({ id: a.id, type: a.type, actorMember: a.actorMember, entityId: a.entityId, summary: a.summary, detail: a.detail, createdAt: a.createdAt, unread: a.actorMember !== me.id && a.createdAt > readAt }));
  },
  async markActivityRead() {
    const db = load();
    const { s } = ctx(db);
    db.reads[s.userId] = now();
    save(db);
  },

  async closedCouple(): Promise<ClosedCouple | null> {
    const db = load();
    const s = session();
    if (!s) return null;
    const recent = db.members
      .filter((m) => m.userId === s.userId)
      .map((m) => ({ m, c: db.couples.find((c) => c.id === m.coupleId)! }))
      .filter(({ c }) => c?.unlinkedAt && Date.now() - new Date(c.unlinkedAt).getTime() < 30 * 86_400_000)
      .sort((a, b) => b.c.unlinkedAt!.localeCompare(a.c.unlinkedAt!))[0];
    if (!recent) return null;
    const partner = db.members.find((x) => x.coupleId === recent.c.id && x.id !== recent.m.id);
    const at = recent.c.unlinkedAt!;
    return { partnerName: partner?.name ?? "your partner", unlinkedAt: at, eraseAfter: new Date(new Date(at).getTime() + 30 * 86_400_000).toISOString(),
      unlinkedByMe: db.activity.some((a) => a.coupleId === recent.c.id && a.actorMember === recent.m.id && a.summary.includes("unlinked")) };
  },
  async unlinkCouple() {
    await wait();
    const db = load();
    const { coupleId, me } = ctx(db);
    log(db, coupleId, "partner_joined", me.id, null, `${me.name} unlinked your shared space`, "Download your copy from Settings within 30 days.");
    db.couples.find((x) => x.id === coupleId)!.unlinkedAt = now();
    save(db);
  },

  /* ---- demo helpers ---- */
  async seedDemo(): Promise<void> {
    // A couple with three months of history, signed in as Priya.
    const db = load();
    const pe = "priya@example.com";
    const ae = "aarav@example.com";
    for (const e of [pe, ae]) if (!db.users.some((u) => u.email === e)) db.users.push({ id: uuid(), email: e });
    const pu = db.users.find((u) => u.email === pe)!;
    const au = db.users.find((u) => u.email === ae)!;
    for (const m of db.members.filter((m) => m.userId === pu.id || m.userId === au.id)) {
      const c = db.couples.find((x) => x.id === m.coupleId);
      if (c) c.unlinkedAt = now();
    }
    save(db);
    sessionStorage.setItem(SESSION, JSON.stringify({ userId: pu.id, email: pe }));
    const coupleId = await demo.createCouple({ me: { name: "Priya", colour: "amber" }, partner: { name: "Aarav", colour: "violet" }, split: { mode: "equal" } });
    const d2 = load();
    const [p, a] = slots(d2, coupleId);
    a.userId = au.id;
    a.joinedAt = now();
    const cat = (k: string) => d2.categories.find((c) => c.coupleId === coupleId && c.key === k)!.id;
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const add = (on: string, amount: number, key: string, title: string | null, payer: Member, kind: Expense["splitKind"] = "rule") => {
      const stamp = new Date(`${on}T${String(3 + Math.floor(rnd() * 12)).padStart(2, "0")}:00:00.000Z`);
      const t = (stamp.getTime() > Date.now() ? new Date(Date.now() - 60_000) : stamp).toISOString();
      d2.expenses.push({
        id: uuid(), clientId: uuid(), coupleId, amountMinor: amount, currency: "INR", title, note: null, categoryId: cat(key), spentOn: on,
        paidBy: payer.id, scope: "shared", ownerMemberId: null, isPrivate: false, splitKind: kind, splitParams: null,
        shares: computeShares(amount, payer.id, p.id, a.id, kind, null, ruleOn(d2, coupleId, on)),
        version: 1, createdBy: payer.id, updatedBy: payer.id, createdAt: t, updatedAt: t, deletedAt: null,
      });
    };
    const start = addMonths(monthOf(today()), -3);
    for (let day = `${start}-01`; day <= today(); day = addDays(day, 1)) {
      const dom = Number(day.slice(8));
      const who = () => (rnd() < 0.55 ? p : a);
      if (dom === 1) add(day, 4_500_000, "rent", "Rent", p);
      if (dom === 5) add(day, 180_000 + Math.round(rnd() * 600) * 100, "utilities", "Electricity bill", a);
      if (dom === 7) add(day, 99_900, "internet_phone", "Broadband", a);
      if (dom === 10) add(day, 600_000, "household_help", "Didi's salary", p);
      if (rnd() < 0.35) add(day, 40_000 + Math.round(rnd() * 180_000 / 100) * 100, "groceries", rnd() < 0.5 ? "Vegetables & fruit" : "Weekly groceries", who());
      if (rnd() < 0.18) add(day, 50_000 + Math.round(rnd() * 250_000 / 100) * 100, "eating_out", rnd() < 0.5 ? "Dinner out" : "Lunch", who(), rnd() < 0.2 ? "treat" : "rule");
      if (rnd() < 0.2) add(day, 25_000 + Math.round(rnd() * 60_000 / 100) * 100, "food_delivery", "Food order", who());
      if (rnd() < 0.25) add(day, 12_000 + Math.round(rnd() * 40_000 / 100) * 100, "cabs", "Cab", who());
      if (rnd() < 0.06) add(day, 150_000 + Math.round(rnd() * 500_000 / 100) * 100, "shopping", "Home things", who());
      if (rnd() < 0.04) add(day, 80_000 + Math.round(rnd() * 300_000 / 100) * 100, "health", "Pharmacy", who());
      if (rnd() < 0.05) add(day, 50_000 + Math.round(rnd() * 150_000 / 100) * 100, "entertainment", "Movie", who());
    }
    d2.budgets.push({ coupleId, categoryId: null, amountMinor: 9_000_000 });
    // They settle up on the last day of every finished month.
    for (let i = 3; i >= 1; i--) {
      const m = addMonths(monthOf(today()), -i);
      const end = `${m}-${String(daysIn(m)).padStart(2, "0")}`;
      let n1 = 0;
      for (const e of d2.expenses) if (e.spentOn <= end) n1 += e.shares[0].paidMinor - e.shares[0].owedMinor;
      for (const st of d2.settlements) n1 += st.fromMember === p.id ? st.amountMinor : -st.amountMinor;
      if (n1 !== 0) {
        const from = n1 > 0 ? a : p;
        d2.settlements.push({ coupleId, id: uuid(), clientId: uuid(), fromMember: from.id, toMember: from.id === p.id ? a.id : p.id, amountMinor: Math.abs(n1), method: "upi", settledOn: end, note: null, createdBy: from.id, createdAt: `${end}T18:00:00.000Z`, deletedAt: null });
      }
    }
    log(d2, coupleId, "partner_joined", a.id, null, "Aarav joined", "You're both in. Everything you add now shows up for both of you.");
    save(d2);
  },
  /** Demo only: become the other partner in this tab. */
  async switchToPartner() {
    const db = load();
    const { partner } = ctx(db);
    const u = db.users.find((x) => x.id === partner.userId);
    if (!u) throw new DataError(409, `${partner.name} hasn't joined yet. Open the invite link in another tab and sign in with a different email.`);
    sessionStorage.setItem(SESSION, JSON.stringify({ userId: u.id, email: u.email }));
    listeners.forEach((l) => l());
  },
  reset() {
    localStorage.removeItem(KEY);
    sessionStorage.clear();
    channel?.postMessage("changed");
    listeners.forEach((l) => l());
  },
};

export type Api = typeof demo;
