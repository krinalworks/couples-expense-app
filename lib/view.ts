// Turns data-layer rows into what the UI components draw.
import type { ExpenseRowData } from "@/components/ui/expense";
import type { Category, Expense, Member } from "@/lib/data";
import { formatMoney } from "@/lib/money";
import type { Person } from "@/lib/partners";

export const person = (m: Member): Person => ({ name: m.name, colour: m.colour, photo: m.photo, joined: !!m.userId });

const fallback: Category = { id: "?", key: "other", name: "Other", icon: "circle", colour: "gray", kind: "variable", position: 999, archived: false };

export function expenseRow(e: Expense, cats: Category[], me: Member, partner: Member): ExpenseRowData {
  const category = cats.find((c) => c.id === e.categoryId) ?? fallback;
  const payer = e.paidBy === me.id ? me : partner;
  const mine = e.paidBy === me.id;
  let meta: string | undefined;
  if (e.scope === "personal") meta = mine ? "just yours" : `just ${partner.name}'s`;
  else if (e.splitKind === "treat") meta = mine ? "your treat" : `${partner.name}'s treat`;
  else if (e.splitKind === "on_behalf") meta = mine ? `for ${partner.name}` : "for you";
  else if (e.shares.length) {
    const other = e.shares.find((s) => s.memberId !== e.paidBy);
    if (other && other.owedMinor) meta = mine ? `${partner.name} owes ${formatMoney(other.owedMinor)}` : `you owe ${formatMoney(other.owedMinor)}`;
  }
  return {
    id: e.id, title: e.title || category.name, category, amountMinor: e.amountMinor,
    paidBy: { ...person(payer), name: mine ? "You" : payer.name }, meta,
    personal: e.scope === "personal", isPrivate: e.isPrivate, deleted: !!e.deletedAt, sync: e.sync, recurring: !!e.recurringRuleId,
  };
}

/** Groups by day, newest first, with each day's total. */
export function byDay<T extends { spentOn: string; amountMinor: number; deletedAt?: string | null }>(list: T[]) {
  const days: { day: string; total: number; items: T[] }[] = [];
  for (const e of list) {
    let d = days.at(-1);
    if (!d || d.day !== e.spentOn) days.push((d = { day: e.spentOn, total: 0, items: [] }));
    d.items.push(e);
    if (!e.deletedAt) d.total += e.amountMinor;
  }
  return days;
}
