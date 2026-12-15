// Dates of a repeating cost. Matches public.recurrence_date in the database:
// occurrence n counts from the first date (the anchor), and monthly or yearly
// dates past the end of a short month land on its last day, then go back to
// the anchor's day (31 Jan → 28 Feb → 31 Mar).

import { DataError, type Frequency, type RecurringInput } from "@/lib/data/types";
import { addDays, addMonths, daysIn } from "@/lib/dates";

export function recurrenceDate(anchor: string, freq: Frequency, n: number): string {
  if (freq === "weekly") return addDays(anchor, 7 * n);
  if (freq === "fortnightly") return addDays(anchor, 14 * n);
  const month = addMonths(anchor.slice(0, 7), freq === "yearly" ? 12 * n : n);
  const day = Math.min(Number(anchor.slice(8, 10)), daysIn(month));
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** The index of the first occurrence on or after `from`, and after `after` if given. */
export function firstIndexFrom(anchor: string, freq: Frequency, from: string, after?: string | null): number {
  let n = 0;
  for (let d = anchor; d < from || (after && d <= after); d = recurrenceDate(anchor, freq, ++n)) {
    if (n > 5000) break;
  }
  return n;
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "Every week", fortnightly: "Every 2 weeks", monthly: "Every month", yearly: "Every year",
};

/** Roughly what a rule costs per month, for the total at the top of the list. */
export function perMonth(amountMinor: number, freq: Frequency): number {
  if (freq === "weekly") return Math.round((amountMinor * 52) / 12);
  if (freq === "fortnightly") return Math.round((amountMinor * 26) / 12);
  if (freq === "yearly") return Math.round(amountMinor / 12);
  return amountMinor;
}

/** The same checks as the database, so the form can say what is wrong before a round trip. */
export function checkRecurring(i: RecurringInput) {
  if (!Number.isInteger(i.amountMinor) || i.amountMinor <= 0) throw new DataError(400, "Enter an amount more than zero.");
  if (i.amountMinor > 10_000_000_000) throw new DataError(400, "That amount is too large.");
  if ((i.title ?? "").length > 80) throw new DataError(400, "Keep the name under 80 characters.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.anchorOn)) throw new DataError(400, "Pick the first date.");
  if (i.endOn && i.endOn < i.anchorOn) throw new DataError(400, "The end date must be after the first date.");
}
