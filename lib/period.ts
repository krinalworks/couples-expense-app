// Settle periods: when the app nudges a couple to settle up. Mirrors
// public.period_bounds in the database.

import { addDays, daysIn, monthOf, parse } from "@/lib/dates";
import { DataError, type SettlePeriod } from "@/lib/data/types";

export const PERIOD_LABEL: Record<SettlePeriod, string> = {
  monthly: "Once a month",
  semi_monthly: "Twice a month",
  biweekly: "Every two weeks",
};

export function checkPeriod(period: SettlePeriod, anchor?: string | null) {
  if (!(period in PERIOD_LABEL)) throw new DataError(400, "Pick how often to settle up.");
  if (period === "biweekly" && !(anchor && /^\d{4}-\d{2}-\d{2}$/.test(anchor))) throw new DataError(400, "Pick a payday to count the two weeks from.");
}

export function periodBounds(period: SettlePeriod, anchor: string | null, on: string): { start: string; end: string } {
  const month = monthOf(on);
  const last = `${month}-${String(daysIn(month)).padStart(2, "0")}`;
  if (period === "monthly") return { start: `${month}-01`, end: last };
  if (period === "semi_monthly") return Number(on.slice(8)) <= 15 ? { start: `${month}-01`, end: `${month}-15` } : { start: `${month}-16`, end: last };
  const a = anchor ?? on;
  const days = Math.round((parse(on).getTime() - parse(a).getTime()) / 86_400_000);
  const start = addDays(a, 14 * Math.floor(days / 14));
  return { start, end: addDays(start, 13) };
}
