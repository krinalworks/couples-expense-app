// Dates are plain yyyy-mm-dd strings in the couple's time zone (IST for now).

const pad = (n: number) => String(n).padStart(2, "0");

export function isoDate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export const today = () => isoDate(new Date());
export function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return isoDate(d);
}
export function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d ?? 1);
}
export const monthOf = (iso: string) => iso.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const d = parse(`${month}-01`);
  d.setMonth(d.getMonth() + n);
  return isoDate(d).slice(0, 7);
}
export function daysIn(month: string): number {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}
export function monthName(month: string, opts: { year?: boolean; short?: boolean } = {}): string {
  return parse(`${month}-01`).toLocaleDateString("en-IN", {
    month: opts.short ? "short" : "long",
    year: opts.year ? "numeric" : undefined,
  });
}
/** "Today", "Yesterday", "Mon, 8 Dec", or "8 Dec 2025" for another year. */
export function dayLabel(iso: string): string {
  const t = today();
  if (iso === t) return "Today";
  if (iso === addDays(t, -1)) return "Yesterday";
  const d = parse(iso);
  const sameYear = iso.slice(0, 4) === t.slice(0, 4);
  return d.toLocaleDateString("en-IN", sameYear ? { weekday: "short", day: "numeric", month: "short" } : { day: "numeric", month: "short", year: "numeric" });
}
/** "just now", "5 min ago", "3 h ago", then the day. */
export function ago(ts: string): string {
  const s = (Date.now() - new Date(ts).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400 && isoDate(new Date(ts)) === today()) return `${Math.floor(s / 3600)} h ago`;
  return dayLabel(isoDate(new Date(ts)));
}
