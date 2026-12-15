// Offline support for the real backend, wrapped around the Supabase data layer
// so no screen changes:
//
// - Reads: every successful read is kept on this phone (localStorage, newest
//   40). When a read fails because there's no signal, the last copy is shown.
// - New expenses: if the save can't reach the server, it waits in an outbox on
//   this phone and shows as "Waiting to sync". The outbox is sent when the
//   phone is back online, the app is reopened, or a screen is focused. Each
//   expense carries its client id, so a save that did reach the server before
//   the connection dropped is never added twice (the database ignores the
//   repeat).
// - Edits, deletes and settlements still need a connection and say so.
//
// What stays on the phone is cleared on sign out. Outbox items belong to the
// couple they were logged in, and only show to that couple.

import type { Api } from "./index";
import { DataError, OfflineError, type Expense, type ExpenseInput, type Id, type ListFilters } from "./types";

const browser = typeof window !== "undefined";
const isOffline = () => browser && navigator.onLine === false;
const CACHE = "couples:offline-cache:v1";
const OUTBOX = "couples:outbox:v1";
const KEEP = 40;
export const PENDING_PREFIX = "pending-";

/* ------------------------------------------------------------ storage --- */

function readJson<T>(key: string, fallback: T): T {
  if (!browser) return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  if (!browser) return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked (private mode): offline copies are a nicety, carry on.
  }
}

interface Cache { owner: string | null; entries: Record<string, { at: number; v: unknown }> }

function cacheGet(key: string): { hit: boolean; v?: unknown } {
  const c = readJson<Cache>(CACHE, { owner: null, entries: {} });
  return key in c.entries ? { hit: true, v: c.entries[key].v } : { hit: false };
}
function cachePut(key: string, v: unknown) {
  const c = readJson<Cache>(CACHE, { owner: null, entries: {} });
  c.entries[key] = { at: Date.now(), v };
  const keys = Object.keys(c.entries);
  if (keys.length > KEEP) {
    keys.sort((a, b) => c.entries[a].at - c.entries[b].at).slice(0, keys.length - KEEP).forEach((k) => delete c.entries[k]);
  }
  writeJson(CACHE, c);
}
/** A different couple (or nobody) is signed in now: forget the last one's copies. */
function cacheOwner(owner: string | null) {
  const c = readJson<Cache>(CACHE, { owner: null, entries: {} });
  if (c.owner !== owner) writeJson(CACHE, { owner, entries: {} });
}
function currentCouple(): { coupleId: Id; meId: Id } | null {
  const c = readJson<Cache>(CACHE, { owner: null, entries: {} });
  const mine = c.entries["myCouple:[]"]?.v as { couple: { id: Id }; me: { id: Id } } | null | undefined;
  return mine ? { coupleId: mine.couple.id, meId: mine.me.id } : null;
}

/* ------------------------------------------------------------- outbox --- */

export interface Pending {
  input: ExpenseInput;
  coupleId: Id;
  meId: Id;
  queuedAt: string;
  error?: string;
}

const outbox = () => readJson<Pending[]>(OUTBOX, []);
const saveOutbox = (list: Pending[]) => writeJson(OUTBOX, list);

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

function asExpense(p: Pending): Expense {
  const i = p.input;
  return {
    id: PENDING_PREFIX + i.clientId, clientId: i.clientId, coupleId: p.coupleId, amountMinor: i.amountMinor, currency: "INR",
    title: i.title ?? null, note: i.note ?? null, categoryId: i.categoryId, spentOn: i.spentOn ?? p.queuedAt.slice(0, 10),
    paidBy: i.paidBy, scope: i.scope ?? "shared", ownerMemberId: i.scope === "personal" ? p.meId : null, isPrivate: !!i.isPrivate,
    splitKind: i.splitKind ?? "rule", splitParams: i.splitParams ?? null, shares: [], version: 0,
    createdBy: null, updatedBy: null, createdAt: p.queuedAt, updatedAt: p.queuedAt, deletedAt: null,
    sync: p.error ? "failed" : "waiting", syncError: p.error,
  };
}

function matches(e: Expense, f: ListFilters): boolean {
  if (f.from && e.spentOn < f.from) return false;
  if (f.to && e.spentOn > f.to) return false;
  if (f.categories?.length && !f.categories.includes(e.categoryId)) return false;
  if (f.paidBy && e.paidBy !== f.paidBy) return false;
  if (f.scope && f.scope !== "all" && e.scope !== f.scope) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    if (!`${e.title ?? ""} ${e.note ?? ""}`.toLowerCase().includes(q)) return false;
  }
  return true;
}

/** This couple's expenses still on the phone, as expenses. */
export function pendingExpenses(): Expense[] {
  const who = currentCouple();
  if (!who) return [];
  return outbox().filter((p) => p.coupleId === who.coupleId).map(asExpense);
}

let flushing: Promise<void> | null = null;

/** Send everything waiting. Stops at the first sign the phone is still offline. */
function flush(inner: Api): Promise<void> {
  if (!browser || flushing) return flushing ?? Promise.resolve();
  if (navigator.onLine === false || outbox().length === 0) return Promise.resolve();
  flushing = (async () => {
    let sent = false;
    for (const p of outbox()) {
      if (p.error) continue;
      const who = currentCouple();
      if (!who || who.coupleId !== p.coupleId) continue;
      try {
        await inner.saveExpense(p.input);
        saveOutbox(outbox().filter((x) => x.input.clientId !== p.input.clientId));
        sent = true;
      } catch (e) {
        if (e instanceof OfflineError) break;
        // The server said no (a category deleted meanwhile, a plan limit...). Keep it and show why.
        const message = e instanceof Error ? e.message : "The server didn't accept this.";
        saveOutbox(outbox().map((x) => (x.input.clientId === p.input.clientId ? { ...x, error: message } : x)));
        sent = true;
      }
    }
    if (sent) changed();
  })().finally(() => { flushing = null; });
  return flushing;
}

/** Try a failed one again (the Retry link on a "Not synced" row). */
export let retryPending: (clientId: Id) => Promise<void> = async () => {};

/* ------------------------------------------------------------ wrapper --- */

const READS = [
  "myCouple", "listCategories", "getExpense", "listExpensesRaw", "memberBalances", "listSettlements", "insightsMonth",
  "listBudgets", "features", "listActivity", "listRecurring", "currentInvite",
] as const;

export function withOffline(inner: Api): Api {
  const wrapped = { ...inner } as Api;
  const w = wrapped as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
  const raw = inner as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;

  for (const name of READS) {
    if (typeof raw[name] !== "function") continue;
    w[name] = async (...args: unknown[]) => {
      const key = `${name}:${JSON.stringify(args)}`;
      // The phone knows it has no connection: don't wait on retries, show the copy.
      if (isOffline()) {
        const c = cacheGet(key);
        if (c.hit) return c.v;
        throw new OfflineError();
      }
      try {
        const v = await raw[name].apply(inner, args);
        if (name === "myCouple") {
          cacheOwner((v as { couple: { id: Id } } | null)?.couple.id ?? null);
          void flush(inner);
        }
        cachePut(key, v);
        return v;
      } catch (e) {
        if (e instanceof OfflineError) {
          const c = cacheGet(key);
          if (c.hit) return c.v;
        }
        throw e;
      }
    };
  }

  // listExpenses goes through listExpensesRaw for its data; add what's waiting on the phone.
  wrapped.listExpenses = async (f: ListFilters = {}) => {
    const list = (await w.listExpensesRaw(f, true)) as Expense[];
    const seen = new Set(list.map((e) => e.clientId));
    const waiting = pendingExpenses().filter((e) => !seen.has(e.clientId) && matches(e, f));
    if (!waiting.length) return list;
    return [...waiting, ...list].sort((a, b) => (a.spentOn === b.spentOn ? b.createdAt.localeCompare(a.createdAt) : b.spentOn.localeCompare(a.spentOn)));
  };

  // Keep the cached version for real ids.
  const cachedGet = w.getExpense;
  wrapped.getExpense = async (id: Id) =>
    id.startsWith(PENDING_PREFIX) ? pendingExpenses().find((e) => e.id === id) ?? null : (cachedGet(id) as Promise<Expense | null>);

  wrapped.saveExpense = async (input: ExpenseInput) => {
    // Changing something that is still waiting on this phone: change it in the outbox.
    if (input.id?.startsWith(PENDING_PREFIX)) {
      const clientId = input.id.slice(PENDING_PREFIX.length);
      const list = outbox();
      const p = list.find((x) => x.input.clientId === clientId);
      if (!p) throw new DataError(404, "This was deleted or isn't yours to see.");
      p.input = { ...input, id: undefined, version: undefined, clientId };
      delete p.error;
      saveOutbox(list);
      changed();
      void flush(inner);
      return asExpense(p);
    }
    try {
      if (isOffline()) throw new OfflineError();
      return await inner.saveExpense(input);
    } catch (e) {
      if (!(e instanceof OfflineError) || input.id) {
        if (e instanceof OfflineError) throw new OfflineError("You're offline. Changes to saved expenses need a connection; new ones save on this phone.");
        throw e;
      }
      const who = currentCouple();
      if (!who) throw e;
      const p: Pending = { input: { ...input }, coupleId: who.coupleId, meId: who.meId, queuedAt: new Date().toISOString() };
      saveOutbox([...outbox().filter((x) => x.input.clientId !== input.clientId), p]);
      changed();
      return asExpense(p);
    }
  };

  wrapped.deleteExpense = async (id: Id) => {
    if (id.startsWith(PENDING_PREFIX)) {
      const clientId = id.slice(PENDING_PREFIX.length);
      const p = outbox().find((x) => x.input.clientId === clientId);
      if (!p) throw new DataError(404, "This was deleted or isn't yours to see.");
      saveOutbox(outbox().filter((x) => x.input.clientId !== clientId));
      changed();
      return { ...asExpense(p), deletedAt: new Date().toISOString() };
    }
    return inner.deleteExpense(id);
  };

  wrapped.subscribe = (fn: () => void) => {
    listeners.add(fn);
    const off = inner.subscribe(fn);
    return () => {
      listeners.delete(fn);
      if (typeof off === "function") off();
    };
  };

  wrapped.signOut = async (...a: Parameters<Api["signOut"]>) => {
    const r = await inner.signOut(...a);
    if (browser) {
      localStorage.removeItem(CACHE);
      localStorage.removeItem(OUTBOX);
    }
    return r;
  };

  retryPending = async (clientId: Id) => {
    saveOutbox(outbox().map((x) => (x.input.clientId === clientId ? { input: x.input, coupleId: x.coupleId, meId: x.meId, queuedAt: x.queuedAt } : x)));
    changed();
    await flush(inner);
  };

  if (browser) {
    window.addEventListener("online", () => void flush(inner));
    document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void flush(inner));
  }
  return wrapped;
}
