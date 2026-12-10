// Same rules as public.compute_shares in replica/schema.sql:
// floor each side, then the payer absorbs the leftover paisa.

import type { Id, Minor, Share, SplitKind, SplitParams, SplitRule } from "./types";

export function computeShares(
  amount: Minor,
  paidBy: Id,
  m1: Id,
  m2: Id,
  kind: SplitKind,
  params: SplitParams | null,
  rule: SplitRule,
): Share[] {
  if (paidBy !== m1 && paidBy !== m2) throw new Error("the payer is not in this couple");
  if (kind === "none" || rule.mode === "tracking_only") return [];
  let o1 = 0;
  let o2 = 0;
  let bps: number | null = null;
  switch (kind) {
    case "rule": bps = rule.slot1Bps; break;
    case "equal": bps = 5000; break;
    case "percent": {
      const b = params?.slot1Bps;
      if (b == null || b < 0 || b > 10000) throw new Error("percent must be 0 to 100");
      bps = b;
      break;
    }
    case "shares": {
      const s1 = params?.slot1Shares ?? -1;
      const s2 = params?.slot2Shares ?? -1;
      if (s1 < 0 || s2 < 0 || s1 + s2 === 0) throw new Error("shares must be zero or more and not both zero");
      o1 = Math.floor((amount * s1) / (s1 + s2));
      o2 = Math.floor((amount * s2) / (s1 + s2));
      break;
    }
    case "exact": {
      const e = params?.slot1OwedMinor;
      if (e == null || e < 0 || e > amount) throw new Error("the parts must add up to the amount");
      o1 = e;
      o2 = amount - e;
      break;
    }
    case "treat":
      o1 = paidBy === m1 ? amount : 0;
      o2 = amount - o1;
      break;
    case "on_behalf":
      o1 = paidBy === m1 ? 0 : amount;
      o2 = amount - o1;
      break;
  }
  if (bps !== null) {
    o1 = Math.floor((amount * bps) / 10000);
    o2 = Math.floor((amount * (10000 - bps)) / 10000);
  }
  const rem = amount - o1 - o2;
  if (paidBy === m1) o1 += rem; else o2 += rem;
  return [
    { memberId: m1, paidMinor: paidBy === m1 ? amount : 0, owedMinor: o1 },
    { memberId: m2, paidMinor: paidBy === m2 ? amount : 0, owedMinor: o2 },
  ];
}

/** Slot 1's share in basis points from two incomes (largest share to the larger income). */
export function bpsFromIncomes(i1: Minor, i2: Minor): number {
  if (i1 + i2 <= 0) return 5000;
  return Math.round((i1 / (i1 + i2)) * 10000);
}
