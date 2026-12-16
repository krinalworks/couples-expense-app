// The Supabase data layer: the same functions as demo.ts, backed by the real
// database. Reads are plain selects that row level security limits to the
// signed-in person's couple; every write is one of the schema's RPC
// functions, which check membership again. Live updates come from the
// private realtime channels couple:{id} and member:{id}, which carry only
// "something changed", never amounts, so each tab re-reads through RLS.

import type { RealtimeChannel, Session as SbSession } from "@supabase/supabase-js";
import { addMonths, daysIn, monthOf, today } from "@/lib/dates";
import type { PartnerColour } from "@/lib/partners";
import { checkQuiet } from "@/lib/notify";
import { checkPeriod } from "@/lib/period";
import { checkRecurring } from "@/lib/recurrence";
import { browserClient } from "@/lib/supabase/client";
import { ACTIVITY_TYPE as TYPE, describeActivity } from "./activity-text";
import type { NewPerson, NewSplit } from "./demo";
import {
  DataError, OfflineError, type Activity, type ClosedCouple, type Balance, type Budget, type Category, type Couple, type Expense,
  type ExpenseInput, type Id, type Invite, type InvitePreview, type ListFilters, type Member, type MonthInsights,
  type NotificationPrefs, type PlanInfo, type PushKeys, type RecurringInput, type RecurringRule, type Session, type SettleMethod, type Settlement, type SettlePeriod, type SplitRule,
} from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const browser = typeof window !== "undefined";
const sb = () => browserClient();

/* --------------------------------------------------------------- errors --- */

const friendly: Record<string, string> = {
  PT400: "That didn't look right. Check the details and try again.",
  PT401: "Please sign in again.",
  PT402: "That's part of Premium.",
  PT403: "You don't have access to that.",
  PT404: "This was deleted or isn't yours to see.",
  PT409: "Your partner changed this a moment ago. Review the latest version.",
};

function fail(error: { code?: string; message?: string; status?: number } | null | undefined): never {
  const code = error?.code ?? "";
  // supabase-js reports a fetch that never got an answer as an error with no code.
  if ((browser && navigator.onLine === false) || (!code && /failed to fetch|networkerror|load failed|network request failed/i.test(error?.message ?? ""))) {
    throw new OfflineError();
  }
  const status = (Number(code.slice(2)) || error?.status || 400) as DataError["status"];
  if (code === "PT400" && error?.message) {
    // The schema's PT400 messages are written for people ("your name must be 1 to 40 characters").
    const m = error.message;
    throw new DataError(400, m.charAt(0).toUpperCase() + m.slice(1) + (m.endsWith(".") ? "" : "."));
  }
  if (code === "PT402") throw new DataError(402, friendly.PT402);
  if (code in friendly) throw new DataError([400, 401, 402, 403, 404, 409].includes(status) ? status : 400, friendly[code]);
  if (code === "23505") throw new DataError(409, "That already exists.");
  if (code === "23514" || code === "22P02" || code === "22003") throw new DataError(400, friendly.PT400);
  if (error?.status === 401 || code === "PGRST301") throw new DataError(401, friendly.PT401);
  throw new DataError(400, "That didn't go through. Check your connection and try again.");
}

async function rpc<T = any>(name: string, args: Row): Promise<T> {
  const { data, error } = await sb().rpc(name, args);
  if (error) fail(error);
  return data as T;
}

/* -------------------------------------------------------------- session --- */

let session: Session | null = null;
let ready = false;
let markReady: () => void = () => {};
// Reads wait for the saved sign-in to be restored, so a fresh page load never
// mistakes "not restored yet" for "signed out" or "no couple".
const restored = new Promise<void>((resolve) => { markReady = resolve; });
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function setSession(s: SbSession | null) {
  const next = s?.user ? { userId: s.user.id, email: s.user.email ?? "" } : null;
  const changed = next?.userId !== session?.userId;
  session = next;
  if (changed) {
    ctxCache = null;
    void wireRealtime();
  }
}

let authWired = false;
function wireAuth() {
  if (!browser || authWired) return;
  authWired = true;
  sb().auth.getSession().then(({ data }) => {
    setSession(data.session);
    ready = true;
    markReady();
    emit();
  });
  sb().auth.onAuthStateChange((_event, s) => {
    const before = session?.userId;
    setSession(s);
    if (before !== session?.userId) emit();
  });
  // Coming back to the app (phone unlocked, tab focused): catch up on anything
  // missed while the realtime socket was asleep.
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && emit());
  window.addEventListener("online", emit);
}

function requireSession(): Session {
  if (!session) throw new DataError(401, friendly.PT401);
  return session;
}

/* ------------------------------------------------------------- context --- */

interface Ctx { coupleId: Id; me: Member; partner: Member; members: [Member, Member]; couple: Row; rules: SplitRule[] }
let ctxCache: { at: number; value: Ctx | null } | null = null;

const toMember = (r: Row): Member => ({
  id: r.id, coupleId: r.couple_id, userId: r.user_id, slot: r.slot, name: r.display_name, colour: r.colour as PartnerColour,
  gender: r.gender ?? undefined, photo: r.avatar_path ? signed.get(r.avatar_path)?.url : undefined, joinedAt: r.joined_at,
});

// Photos live in a private bucket, so screens get short-lived links. Each file
// name is unique, so a link is reused until it's close to expiring: the same
// URL means the browser shows the photo from its cache without a flicker.
const signed = new Map<string, { url: string; until: number }>();
async function signPhotos(rows: Row[]) {
  const due = rows.map((r) => r.avatar_path as string | null).filter((p): p is string => !!p && !((signed.get(p)?.until ?? 0) > Date.now()));
  if (!due.length) return;
  const { data } = await sb().storage.from("avatars").createSignedUrls(due, 3600);
  for (const d of data ?? []) if (d.signedUrl && d.path) signed.set(d.path, { url: d.signedUrl, until: Date.now() + 50 * 60_000 });
}
const toRule = (r: Row): SplitRule => ({
  effectiveFrom: r.effective_from, mode: r.mode, slot1Bps: r.slot1_bps,
  slot1IncomeMinor: r.slot1_income_minor ?? undefined, slot2IncomeMinor: r.slot2_income_minor ?? undefined,
});

async function loadCtx(force = false): Promise<Ctx | null> {
  if (browser) {
    wireAuth();
    await restored;
  }
  const s = session;
  if (!s) return null;
  if (!force && ctxCache && Date.now() - ctxCache.at < 1500) return ctxCache.value;
  const { data: mine, error } = await sb().from("members").select("couple_id").eq("user_id", s.userId).is("left_at", null).maybeSingle();
  if (error) fail(error);
  if (!mine) {
    ctxCache = { at: Date.now(), value: null };
    return null;
  }
  const [c, ms, rs] = await Promise.all([
    sb().from("couples").select("*").eq("id", mine.couple_id).maybeSingle(),
    sb().from("members").select("*").eq("couple_id", mine.couple_id).order("slot"),
    sb().from("split_rules").select("*").eq("couple_id", mine.couple_id).order("effective_from"),
  ]);
  if (c.error || ms.error || rs.error) fail(c.error ?? ms.error ?? rs.error);
  if (!c.data || c.data.status !== "active" || (ms.data ?? []).length !== 2) {
    ctxCache = { at: Date.now(), value: null };
    return null;
  }
  await signPhotos(ms.data as Row[]);
  const members = (ms.data as Row[]).map(toMember) as [Member, Member];
  const me = members.find((m) => m.userId === s.userId)!;
  const value: Ctx = { coupleId: c.data.id, me, partner: members.find((m) => m.id !== me.id)!, members, couple: c.data, rules: (rs.data as Row[]).map(toRule) };
  ctxCache = { at: Date.now(), value };
  return value;
}

async function ctx(): Promise<Ctx> {
  if (browser) {
    wireAuth();
    await restored;
  }
  requireSession();
  const c = await loadCtx();
  if (!c) throw new DataError(403, "You're not in a couple yet.");
  return c;
}
const invalidate = () => { ctxCache = null; };
const changed = () => { invalidate(); emit(); };

function ruleOn(rules: SplitRule[], on: string): SplitRule {
  return [...rules].reverse().find((r) => r.effectiveFrom <= on) ?? rules[0];
}

/* ------------------------------------------------------------ realtime --- */

let channels: RealtimeChannel[] = [];
let wiredFor: string | null = null;

async function wireRealtime() {
  if (!browser) return;
  const c = session ? await loadCtx() : null;
  const key = c ? `${c.coupleId}:${c.me.id}` : null;
  if (key === wiredFor) return;
  wiredFor = key;
  await Promise.all(channels.map((ch) => sb().removeChannel(ch)));
  channels = [];
  if (!c) return;
  await sb().realtime.setAuth();
  for (const topic of [`couple:${c.coupleId}`, `member:${c.me.id}`]) {
    channels.push(
      sb().channel(topic, { config: { private: true } })
        .on("broadcast", { event: "activity" }, () => changed())
        .subscribe(),
    );
  }
}

/* --------------------------------------------------------------- mapping --- */

function toExpense(r: Row, members: Member[]): Expense {
  const memberOf = (userId: string | null) => members.find((m) => m.userId === userId)?.id ?? null;
  return {
    id: r.id, clientId: r.client_id, coupleId: r.couple_id, amountMinor: Number(r.amount_minor), currency: "INR",
    title: r.title, note: r.note, categoryId: r.category_id, spentOn: r.spent_on, paidBy: r.paid_by, scope: r.scope,
    ownerMemberId: r.owner_member_id, isPrivate: r.is_private, splitKind: r.split_kind, recurringRuleId: r.recurring_rule_id ?? null,
    splitParams: r.split_params ? {
      slot1Bps: r.split_params.slot1_bps, slot1Shares: r.split_params.slot1_shares,
      slot2Shares: r.split_params.slot2_shares, slot1OwedMinor: r.split_params.slot1_owed_minor,
    } : null,
    shares: ((r.expense_shares ?? []) as Row[])
      .map((s) => ({ memberId: s.member_id, paidMinor: Number(s.paid_minor), owedMinor: Number(s.owed_minor) }))
      .sort((a, b) => (members.find((m) => m.id === a.memberId)?.slot ?? 0) - (members.find((m) => m.id === b.memberId)?.slot ?? 0)),
    version: r.version, createdBy: memberOf(r.created_by), updatedBy: memberOf(r.updated_by),
    createdAt: r.created_at, updatedAt: r.updated_at, deletedAt: r.deleted_at,
  };
}
const SHARES = "*, expense_shares(member_id, paid_minor, owed_minor)";

function toSettlement(r: Row, members: Member[]): Settlement {
  return {
    id: r.id, clientId: r.client_id, fromMember: r.from_member_id, toMember: r.to_member_id, amountMinor: Number(r.amount_minor),
    method: r.method, settledOn: r.settled_on, note: r.note, createdBy: members.find((m) => m.userId === r.created_by)?.id ?? null,
    createdAt: r.created_at, deletedAt: r.deleted_at,
  };
}

function splitParamsOut(p: ExpenseInput["splitParams"]) {
  if (!p) return null;
  const o: Row = {};
  if (p.slot1Bps !== undefined) o.slot1_bps = p.slot1Bps;
  if (p.slot1Shares !== undefined) o.slot1_shares = p.slot1Shares;
  if (p.slot2Shares !== undefined) o.slot2_shares = p.slot2Shares;
  if (p.slot1OwedMinor !== undefined) o.slot1_owed_minor = p.slot1OwedMinor;
  return o;
}

function splitOut(split: NewSplit) {
  return {
    mode: split.mode, slot1_bps: split.slot1Bps,
    slot1_income_minor: split.slot1IncomeMinor, slot2_income_minor: split.slot2IncomeMinor,
  };
}

/* -------------------------------------------------------------- invites --- */

const INVITE_KEY = (coupleId: Id) => `couples-invite-${coupleId}`;
const looksLikeCode = (k: string) => k.replace(/\s/g, "").length <= 8;
const joinReason: Record<string, "invalid" | "expired" | "already_in_couple" | "own_invite" | "too_many_attempts"> = {
  invalid_or_expired: "invalid", couple_full: "invalid", already_in_couple: "already_in_couple",
  own_invite: "own_invite", too_many_attempts: "too_many_attempts",
};

/* ------------------------------------------------------------------- API --- */

export const supabaseApi = {
  isDemo: false as boolean,
  isReady: () => ready,

  subscribe(fn: () => void) {
    wireAuth();
    listeners.add(fn);
    return () => void listeners.delete(fn);
  },

  /* ---- auth ---- */
  async sendCode(email: string) {
    const e = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) throw new DataError(400, "Enter a full email address, like name@example.com.");
    const { error } = await sb().auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } });
    if (error) {
      if (error.status === 429 || /rate|seconds/i.test(error.message)) throw new DataError(400, "We just sent a code. Wait a minute before asking for another.");
      throw new DataError(400, "We couldn't send the code. Check the address and try again.");
    }
    sessionStorage.setItem("couples-pending-email", e);
  },
  pendingEmail(): string | null {
    return browser ? sessionStorage.getItem("couples-pending-email") : null;
  },
  async verifyCode(email: string, code: string): Promise<Session> {
    const { data, error } = await sb().auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: "email" });
    if (error || !data.session) {
      if (error?.status === 429) throw new DataError(400, "Too many tries. Wait a few minutes, then send a new code.");
      throw new DataError(400, "That code didn't match or has expired. Check the latest email, or send a new code.");
    }
    setSession(data.session);
    sessionStorage.removeItem("couples-pending-email");
    emit();
    return session!;
  },
  getSession: (): Session | null => session,
  async signOut(everywhere = false) {
    await sb().auth.signOut({ scope: everywhere ? "global" : "local" });
    setSession(null);
    emit();
  },

  /* ---- couple ---- */
  async myCouple(): Promise<{ couple: Couple; me: Member; partner: Member } | null> {
    const c = await loadCtx();
    if (!c) return null;
    const couple: Couple = {
      id: c.coupleId, name: c.couple.name, currency: "INR", createdAt: c.couple.created_at,
      personalSpace: c.couple.personal_space_enabled,
      settlePeriod: c.couple.settle_period ?? "monthly", periodAnchor: c.couple.period_anchor ?? null, members: c.members, splitRule: ruleOn(c.rules, today()),
    };
    return { couple, me: c.me, partner: c.partner };
  },

  async createCouple(input: { name?: string | null; me: NewPerson; partner: NewPerson; split: NewSplit }): Promise<Id> {
    requireSession();
    const id = await rpc<string>("create_couple", {
      p: {
        name: input.name ?? null,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
        me: { display_name: input.me.name.trim(), colour: input.me.colour, gender: input.me.gender },
        partner: { display_name: input.partner.name.trim(), colour: input.partner.colour, gender: input.partner.gender },
        split: splitOut(input.split),
      },
    });
    invalidate();
    await wireRealtime();
    emit();
    return id;
  },

  async updateMember(id: Id, f: Partial<Pick<Member, "name" | "colour" | "gender" | "photo">>) {
    if (f.name !== undefined && (f.name.trim().length < 1 || f.name.trim().length > 40)) throw new DataError(400, "Names are 1 to 40 characters.");
    const p: Row = { member_id: id };
    if (f.name !== undefined) p.display_name = f.name.trim();
    if (f.colour) p.colour = f.colour;
    if (f.gender !== undefined) p.gender = f.gender ?? null;
    await rpc("update_member", { p });
    changed();
  },

  /** Saves a photo (already squared and shrunk on the phone), or removes it with null. */
  async setMemberPhoto(memberId: Id, photo: Blob | null) {
    const { coupleId } = await ctx();
    const { data: old } = await sb().from("members").select("avatar_path").eq("id", memberId).maybeSingle();
    let path: string | null = null;
    if (photo) {
      const ext = photo.type === "image/webp" ? "webp" : photo.type === "image/png" ? "png" : "jpg";
      path = `${coupleId}/${memberId}-${crypto.randomUUID()}.${ext}`;
      const up = await sb().storage.from("avatars").upload(path, photo, { contentType: photo.type, cacheControl: "31536000", upsert: false });
      if (up.error) throw new DataError(400, /size|exceed/i.test(up.error.message) ? "That photo is too big. Choose a smaller one." : "Couldn't upload the photo. Try again.");
    }
    try {
      await rpc("update_member", { p: { member_id: memberId, avatar_path: path } });
    } catch (e) {
      if (path) await sb().storage.from("avatars").remove([path]);
      throw e;
    }
    if (old?.avatar_path) await sb().storage.from("avatars").remove([old.avatar_path]);   // best effort
    changed();
  },

  async setSplitRule(split: NewSplit) {
    const { coupleId } = await ctx();
    await rpc("set_split_rule", { p: { couple_id: coupleId, ...splitOut(split) } });
    changed();
  },

  async updateCouple(f: { name?: string | null; personalSpace?: boolean; settlePeriod?: SettlePeriod; periodAnchor?: string | null }) {
    const { coupleId } = await ctx();
    if (f.settlePeriod !== undefined) {
      checkPeriod(f.settlePeriod, f.periodAnchor);
      await rpc("update_couple", { p: { couple_id: coupleId, settle_period: f.settlePeriod, period_anchor: f.settlePeriod === "biweekly" ? f.periodAnchor : null } });
    }
    if (f.name !== undefined) {
      const n = f.name?.trim() || null;
      if (n && n.length > 40) throw new DataError(400, "Keep the name under 40 characters.");
      await rpc("update_couple", { p: { couple_id: coupleId, name: n } });
    }
    if (f.personalSpace !== undefined) await rpc("set_personal_space", { p_couple: coupleId, p_enabled: f.personalSpace });
    changed();
  },

  // S35: closes the shared space for both. The data stays readable to neither
  // and is purged after 30 days; each partner can download a copy first.
  async closedCouple(): Promise<ClosedCouple | null> {
    const { data, error } = await sb().rpc("my_closed_couple");
    if (error) throw fail(error);
    if (!data) return null;
    return { partnerName: data.partner_name, unlinkedAt: data.unlinked_at, eraseAfter: data.erase_after, unlinkedByMe: !!data.unlinked_by_me };
  },
  async unlinkCouple() {
    await ctx();
    let r: Response;
    try {
      r = await fetch("/api/couple/unlink", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    } catch {
      throw new OfflineError();
    }
    if (!r.ok) throw new DataError(r.status === 409 ? 409 : r.status === 403 ? 403 : 400, ((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "Couldn't unlink. Try again.");
    await loadCtx(true);
    changed();
  },

  /* ---- invites ---- */
  async createInvite(): Promise<Invite> {
    const { coupleId, partner } = await ctx();
    if (partner.userId) throw new DataError(409, `${partner.name} has already joined.`);
    const r = await rpc<Row>("create_invite", { p_couple: coupleId });
    const inv: Invite = { code: r.code, token: r.token, expiresAt: r.expires_at };
    // The token is shown once (only its hash is stored), so this device keeps a copy to show again.
    localStorage.setItem(INVITE_KEY(coupleId), JSON.stringify(inv));
    return inv;
  },
  async currentInvite(): Promise<Invite | null> {
    const { coupleId } = await ctx();
    const raw = localStorage.getItem(INVITE_KEY(coupleId));
    if (!raw) return null;
    const inv = JSON.parse(raw) as Invite;
    const { data } = await sb().from("invites").select("code, expires_at").eq("couple_id", coupleId)
      .is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (!data || data.code !== inv.code) {
      localStorage.removeItem(INVITE_KEY(coupleId));
      return null;
    }
    return inv;
  },
  async revokeInvite() {
    const { coupleId } = await ctx();
    await rpc("revoke_invite", { p_couple: coupleId });
    localStorage.removeItem(INVITE_KEY(coupleId));
  },
  async previewInvite(tokenOrCode: string): Promise<InvitePreview | null> {
    const k = tokenOrCode.trim();
    if (looksLikeCode(k)) {
      // Codes are short, so they can't be looked up without signing in and
      // counting tries (accept_invite does). Show a plain join form instead.
      return { inviterName: "your partner", inviterColour: "amber", placeholderName: "", placeholderColour: "violet", expired: false, fromCode: true };
    }
    const r = await rpc<Row | null>("preview_invite", { p_token: k });
    if (!r) return null;
    return {
      inviterName: r.inviter_name, inviterColour: r.inviter_colour, placeholderName: r.your_name,
      placeholderColour: r.inviter_colour === "violet" ? "amber" : "violet", expired: false,
    };
  },
  async acceptInvite(tokenOrCode: string, profile?: Partial<NewPerson>):
    Promise<{ ok: true } | { ok: false; reason: "invalid" | "expired" | "already_in_couple" | "own_invite" | "too_many_attempts" }> {
    requireSession();
    const k = tokenOrCode.trim();
    const code = looksLikeCode(k);
    const r = await rpc<Row>("accept_invite", {
      p_token: code ? null : k,
      p_code: code ? k.toUpperCase().replace(/\s/g, "") : null,
      p_profile: { display_name: profile?.name?.trim() || undefined, colour: profile?.colour, gender: profile?.gender },
    });
    if (!r.ok) return { ok: false, reason: joinReason[r.reason] ?? "invalid" };
    invalidate();
    await wireRealtime();
    emit();
    return { ok: true };
  },

  /* ---- categories ---- */
  async listCategories(): Promise<Category[]> {
    const { coupleId } = await ctx();
    const { data, error } = await sb().from("categories").select("*").eq("couple_id", coupleId).order("sort");
    if (error) fail(error);
    return (data as Row[]).map((c, i) => ({
      id: c.id, key: c.template_key ?? c.id, name: c.name, icon: c.icon, colour: c.colour, kind: c.kind ?? "variable",
      position: i, archived: !!c.archived_at,
    }));
  },

  /* ---- expenses ---- */
  async saveExpense(input: ExpenseInput): Promise<Expense> {
    const { coupleId, members } = await ctx();
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    if (input.amountMinor > 10_000_000_000) throw new DataError(400, "That amount is too large.");
    const title = input.title?.trim() || null;
    if (title && title.length > 80) throw new DataError(400, "Keep the name under 80 characters.");
    const scope = input.scope ?? "shared";
    const p: Row = {
      couple_id: coupleId, client_id: input.clientId, amount_minor: input.amountMinor, title, note: input.note?.trim() || null,
      category_id: input.categoryId, spent_on: input.spentOn ?? today(), paid_by: input.paidBy, scope,
      is_private: scope === "personal" && !!input.isPrivate,
      split_kind: scope === "personal" ? "none" : input.splitKind ?? "rule",
      split_params: scope === "personal" ? null : splitParamsOut(input.splitParams),
      source: "manual",
    };
    if (input.id) {
      p.id = input.id;
      if (input.version !== undefined) p.version = input.version;
    }
    const { data, error } = await sb().rpc("save_expense", { p });
    if (error) {
      if (error.code === "PT409" && input.id) {
        const latest = await supabaseApi.getExpense(input.id);
        const by = members.find((m) => m.id === latest?.updatedBy)?.name ?? "Your partner";
        throw new DataError(409, `${by} changed this a moment ago. Review the latest version.`);
      }
      fail(error);
    }
    const saved = await supabaseApi.getExpense((data as Row).id);
    emit();
    return saved ?? toExpense(data as Row, members);
  },

  async getExpense(id: Id): Promise<Expense | null> {
    const { members } = await ctx();
    const { data, error } = await sb().from("expenses").select(SHARES).eq("id", id).maybeSingle();
    if (error) fail(error);
    return data ? toExpense(data, members) : null;
  },

  async deleteExpense(id: Id) {
    const { members } = await ctx();
    const r = await rpc<Row>("delete_expense", { p_id: id });
    emit();
    return toExpense(r, members);
  },

  async restoreExpense(id: Id) {
    const { members } = await ctx();
    const r = await rpc<Row>("restore_expense", { p_id: id });
    emit();
    return toExpense(r, members);
  },

  listExpenses(f: ListFilters = {}): Promise<Expense[]> {
    return listExpensesWith(f, true);
  },

  async listExpensesRaw(f: ListFilters = {}, matchCategories = false): Promise<Expense[]> {
    const { coupleId, members } = await ctx();
    const want = f.limit ?? 500;
    const out: Expense[] = [];
    let cursor: Row | undefined;
    // Category names aren't searched by the database; match them here.
    const categoryIds = f.categories?.length ? f.categories : undefined;
    let q = f.q?.trim() || undefined;
    if (matchCategories && q && !/^[\d,.]+$/.test(q)) {
      const cats = await supabaseApi.listCategories();
      const hit = cats.filter((c) => c.name.toLowerCase().includes(q!.toLowerCase())).map((c) => c.id);
      if (hit.length) {
        // A category match: list that category (and still honour any category filter).
        const narrowed = categoryIds ? hit.filter((id) => categoryIds!.includes(id)) : hit;
        const [byText, byCat] = await Promise.all([
          // Without category matching, or this would call itself forever.
          listExpensesWith({ ...f, q, categories: categoryIds }, false),
          narrowed.length ? listExpensesWith({ ...f, q: undefined, categories: narrowed }, false) : Promise.resolve([]),
        ]);
        const seen = new Set<Id>();
        return [...byText, ...byCat].filter((e) => !seen.has(e.id) && seen.add(e.id))
          .sort((a, b) => b.spentOn.localeCompare(a.spentOn) || b.createdAt.localeCompare(a.createdAt)).slice(0, want);
      }
    }
    if (q && /^[\d,.]+$/.test(q)) q = q.replace(/,/g, "");
    while (out.length < want) {
      const page = await rpc<Row[]>("list_expenses", {
        p: {
          couple_id: coupleId, q, from: f.from, to: f.to, category_ids: categoryIds, paid_by: f.paidBy,
          scope: f.scope && f.scope !== "all" ? f.scope : undefined, include_deleted: !!f.includeDeleted,
          limit: Math.min(200, want - out.length), cursor,
        },
      });
      if (!page.length) break;
      // Shares for this page, in one query.
      const { data: shares, error } = await sb().from("expense_shares").select("expense_id, member_id, paid_minor, owed_minor")
        .in("expense_id", page.map((e) => e.id));
      if (error) fail(error);
      for (const e of page) out.push(toExpense({ ...e, expense_shares: (shares as Row[]).filter((s) => s.expense_id === e.id) }, members));
      const last = page[page.length - 1];
      cursor = { spent_on: last.spent_on, created_at: last.created_at, id: last.id };
      if (page.length < 200) break;
    }
    return out;
  },

  /* ---- balance and settling ---- */
  async memberBalances(): Promise<Balance[]> {
    const { coupleId, members } = await ctx();
    const { data, error } = await sb().from("member_balances").select("member_id, net_minor").eq("couple_id", coupleId);
    if (error) fail(error);
    return members.map((m) => ({ memberId: m.id, netMinor: Number((data as Row[]).find((r) => r.member_id === m.id)?.net_minor ?? 0) }));
  },

  async recordSettlement(input: { clientId: Id; from: Id; to: Id; amountMinor: number; method: SettleMethod; settledOn?: string; note?: string }): Promise<Settlement> {
    const { coupleId, members } = await ctx();
    if (input.from === input.to) throw new DataError(400, "Pick who paid whom.");
    if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    const r = await rpc<Row>("record_settlement", {
      p: {
        couple_id: coupleId, client_id: input.clientId, from_member_id: input.from, to_member_id: input.to,
        amount_minor: input.amountMinor, method: input.method, settled_on: input.settledOn, note: input.note?.trim() || null,
      },
    });
    emit();
    return toSettlement(r, members);
  },
  async listSettlements(): Promise<Settlement[]> {
    const { coupleId, members } = await ctx();
    const { data, error } = await sb().from("settlements").select("*").eq("couple_id", coupleId).is("deleted_at", null)
      .order("settled_on", { ascending: false }).order("created_at", { ascending: false }).limit(500);
    if (error) fail(error);
    return (data as Row[]).map((r) => toSettlement(r, members));
  },
  async deleteSettlement(id: Id) {
    await rpc("delete_settlement", { p_id: id });
    emit();
  },

  /* ---- insights ---- */
  async insightsMonth(month: string, view: "us" | "me" = "us"): Promise<MonthInsights> {
    const { coupleId, members } = await ctx();
    const ask = (m: string) => rpc<Row>("insights_month", { p_couple: coupleId, p_month: `${m}-01`, p_view: view });
    const [cur, ...earlier] = await Promise.all([month, addMonths(month, -1), addMonths(month, -2), addMonths(month, -3)].map(ask));
    const dim = daysIn(month);
    const t = today();
    const isCurrent = monthOf(t) === month;
    const lastDay = isCurrent ? Number(t.slice(8, 10)) : dim;
    const days = Array.from({ length: lastDay }, () => 0);
    for (const d of cur.by_day as Row[]) {
      const i = Number(String(d.day).slice(8, 10)) - 1;
      if (i < days.length) days[i] += Number(d.total_minor);
    }
    const curves: number[][] = [];
    for (const r of earlier) {
      if (!(r.by_day as Row[]).length) continue;
      const per = Array.from({ length: dim }, () => 0);
      for (const d of r.by_day as Row[]) per[Math.min(Number(String(d.day).slice(8, 10)), dim) - 1] += Number(d.total_minor);
      let run = 0;
      curves.push(per.map((v) => (run += v)));
    }
    const usualCumulative = curves.length ? Array.from({ length: dim }, (_, i) => Math.round(curves.reduce((s, c) => s + c[i], 0) / curves.length)) : [];
    const contribution = cur.contribution as Row[];
    return {
      month, view, totalMinor: Number(cur.total_minor), count: Number(cur.count),
      lastMonthSameDayMinor: Number(cur.prev_same_day_minor), lastMonthTotalMinor: Number(cur.prev_total_minor),
      byPayer: members.map((m) => ({ memberId: m.id, minor: view === "us" ? Number(contribution.find((c) => c.member_id === m.id)?.paid_minor ?? 0) : 0 })),
      categories: (cur.by_category as Row[]).map((c) => ({ categoryId: c.category_id, minor: Number(c.total_minor), count: Number(c.count) })),
      days, usualCumulative, budget: view === "us" && cur.budget ? Number(cur.budget.amount_minor) : null,
      daysInMonth: dim, today: isCurrent ? lastDay : null,
    };
  },

  /* ---- budgets ---- */
  async listBudgets(): Promise<Budget[]> {
    const { coupleId } = await ctx();
    const thisMonth = `${monthOf(today())}-01`;
    const { data, error } = await sb().from("budgets").select("category_id, amount_minor, starts_month, ends_month")
      .eq("couple_id", coupleId).lte("starts_month", thisMonth);
    if (error) fail(error);
    return (data as Row[]).filter((b) => !b.ends_month || b.ends_month >= thisMonth)
      .map((b) => ({ categoryId: b.category_id, amountMinor: Number(b.amount_minor) }));
  },
  async setBudget(categoryId: Id | null, amountMinor: number) {
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
    const { coupleId } = await ctx();
    await rpc("set_budget", { p: { couple_id: coupleId, category_id: categoryId, amount_minor: amountMinor } });
    emit();
  },
  async clearBudget(categoryId: Id | null) {
    const { coupleId } = await ctx();
    await rpc("clear_budget", { p_couple: coupleId, p_category: categoryId });
    emit();
  },

  /* ---- repeating costs ---- */
  async listRecurring(): Promise<RecurringRule[]> {
    const { coupleId } = await ctx();
    const { data, error } = await sb().from("recurring_rules")
      .select("id, title, amount_minor, category_id, paid_by, scope, is_private, frequency, anchor_on, next_due_on, end_on, remind_days_before, auto_post, paused_at, created_at")
      .eq("couple_id", coupleId).is("deleted_at", null).order("next_due_on");
    if (error) fail(error);
    return (data as Row[]).map(toRecurring);
  },
  async saveRecurring(input: RecurringInput): Promise<RecurringRule> {
    checkRecurring(input);
    const { coupleId } = await ctx();
    const row = await rpc<Row>("save_recurring_rule", { p: {
      couple_id: coupleId, id: input.id ?? null, title: input.title?.trim() || null, amount_minor: input.amountMinor,
      category_id: input.categoryId, paid_by: input.paidBy, scope: input.scope, frequency: input.frequency,
      anchor_on: input.anchorOn, end_on: input.endOn, remind_days_before: input.remindDaysBefore, auto_post: input.autoPost,
      start_after: input.skipFirst ? input.anchorOn : null,
    } });
    emit();
    return toRecurring(row);
  },
  async setRecurringPaused(id: Id, paused: boolean) {
    await rpc("set_recurring_paused", { p_id: id, p_paused: paused });
    emit();
  },
  async deleteRecurring(id: Id) {
    await rpc("delete_recurring_rule", { p_id: id });
    emit();
  },

  /* ---- notifications ---- */
  async notificationPrefs(): Promise<NotificationPrefs> {
    const { data: u } = await sb().auth.getUser();
    if (!u.user) throw new DataError(401, "Sign in again.");
    const { data, error } = await sb().from("notification_prefs").select("*").eq("user_id", u.user.id).maybeSingle();
    if (error) fail(error);
    return {
      partnerActivity: data?.partner_activity ?? true, budgetAlerts: data?.budget_alerts ?? true,
      billReminders: data?.bill_reminders ?? true, weeklySummary: data?.weekly_summary ?? true,
      quietStart: data?.quiet_start?.slice(0, 5) ?? null, quietEnd: data?.quiet_end?.slice(0, 5) ?? null,
    };
  },
  async setNotificationPrefs(p: NotificationPrefs) {
    checkQuiet(p);
    const { data: u } = await sb().auth.getUser();
    if (!u.user) throw new DataError(401, "Sign in again.");
    const { error } = await sb().from("notification_prefs").upsert({
      user_id: u.user.id, partner_activity: p.partnerActivity, budget_alerts: p.budgetAlerts, bill_reminders: p.billReminders,
      weekly_summary: p.weeklySummary, quiet_start: p.quietStart, quiet_end: p.quietEnd,
    });
    if (error) fail(error);
    emit();
  },
  /** Remembers this phone's push address. A phone passed to someone else is moved to them. */
  async savePushSubscription(sub: PushKeys) {
    const { data: u } = await sb().auth.getUser();
    if (!u.user) throw new DataError(401, "Sign in again.");
    await sb().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    const { error } = await sb().from("push_subscriptions").insert({
      user_id: u.user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth_key: sub.keys.auth,
      user_agent: navigator.userAgent.slice(0, 300),
    });
    if (error && error.code !== "23505") fail(error);
  },
  async removePushSubscription(endpoint: string) {
    await sb().from("push_subscriptions").delete().eq("endpoint", endpoint);
  },

  /* ---- plan ---- */
  async features(): Promise<PlanInfo> {
    const { coupleId } = await ctx();
    const [f, s] = await Promise.all([
      rpc<Row>("couple_features", { p_couple: coupleId }),
      sb().from("subscriptions").select("status, plan_code, current_period_end").eq("couple_id", coupleId)
        .neq("status", "created").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return {
      plan: f.plan, features: f.features ?? [], trialEndsAt: f.trial_ends_at ?? null,
      subscription: s.data ? { status: s.data.status, planCode: s.data.plan_code, currentPeriodEnd: s.data.current_period_end } : null,
    };
  },

  /* ---- activity ---- */
  async listActivity(): Promise<(Activity & { unread: boolean })[]> {
    const { coupleId, me, members } = await ctx();
    const [acts, reads, cats] = await Promise.all([
      sb().from("activity").select("*").eq("couple_id", coupleId).order("created_at", { ascending: false }).limit(200),
      sb().from("activity_reads").select("last_read_at").eq("member_id", me.id).maybeSingle(),
      sb().from("categories").select("id, name").eq("couple_id", coupleId),
    ]);
    if (acts.error) fail(acts.error);
    const readAt = reads.data?.last_read_at ?? "";
    const catNames = new Map(((cats.data ?? []) as Row[]).map((c) => [c.id as Id, c.name as string]));
    return (acts.data as Row[])
      .filter((a) => a.type !== "weekly_summary")
      .map((a) => ({
        id: String(a.id), type: TYPE[a.type] ?? "split_changed", actorMember: a.actor_member_id, entityId: a.entity_id,
        ...describeActivity(a, members, catNames), createdAt: a.created_at,
        unread: a.actor_member_id !== me.id && new Date(a.created_at) > new Date(readAt || 0),
      }));
  },
  async markActivityRead() {
    const { me } = await ctx();
    const { error } = await sb().from("activity_reads").upsert({ member_id: me.id, last_read_at: new Date().toISOString() });
    if (error) fail(error);
    emit();
  },

  /* ---- demo-only helpers (hidden when isDemo is false) ---- */
  async seedDemo(): Promise<void> {
    throw new DataError(400, "Sample data is only in the demo.");
  },
  async switchToPartner() {
    throw new DataError(400, "Sign in as your partner on their own phone.");
  },
  reset() {},
};

/** Lists expenses; with matchCategories, a search also matches category names. */
function listExpensesWith(f: ListFilters, matchCategories: boolean): Promise<Expense[]> {
  return supabaseApi.listExpensesRaw(f, matchCategories);
}

function toRecurring(r: Row): RecurringRule {
  return {
    id: r.id, title: r.title, amountMinor: Number(r.amount_minor), categoryId: r.category_id, paidBy: r.paid_by,
    scope: r.scope, isPrivate: r.is_private, frequency: r.frequency, anchorOn: r.anchor_on, nextDueOn: r.next_due_on,
    endOn: r.end_on, remindDaysBefore: r.remind_days_before, autoPost: r.auto_post, paused: !!r.paused_at, createdAt: r.created_at,
  };
}

