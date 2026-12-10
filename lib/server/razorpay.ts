// Razorpay Subscriptions over its official REST API, with the user's own
// keys. Test mode until /replica-deploy: test keys start with rzp_test_.

import "server-only";

const BASE = "https://api.razorpay.com/v1";

export const razorpayConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

export const plans = {
  monthly: { env: "RAZORPAY_PLAN_MONTHLY", totalCount: 120 },
  yearly: { env: "RAZORPAY_PLAN_YEARLY", totalCount: 10 },
} as const;
export type PlanCode = keyof typeof plans;

export function planId(code: PlanCode) {
  return process.env[plans[code].env] ?? null;
}

async function call<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const res = await fetch(BASE + path, {
    method,
    headers: { authorization: `Basic ${auth}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay ${res.status}: ${data?.error?.description ?? "request failed"}`);
  return data as T;
}

export interface RzSubscription {
  id: string;
  plan_id: string;
  status: string;
  current_end: number | null;
  short_url?: string;
  notes?: Record<string, string>;
}

export const createSubscription = (plan_id: string, total_count: number, notes: Record<string, string>) =>
  call<RzSubscription>("POST", "/subscriptions", { plan_id, total_count, customer_notify: 1, notes });

/** Ends at the end of the paid period, or now when deleting an account. */
export const cancelSubscription = (id: string, atCycleEnd: boolean) =>
  call<RzSubscription>("POST", `/subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 });

export const fetchSubscription = (id: string) => call<RzSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);

export const STATUSES = ["created", "authenticated", "active", "pending", "halted", "paused", "cancelled", "completed", "expired"] as const;
export const LIVE = ["created", "authenticated", "active", "pending"];
