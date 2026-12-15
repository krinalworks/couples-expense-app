// Turns an activity row from the database into the sentence the feed and
// push notifications show. Runs in the browser and on the server.

import { formatMoney } from "@/lib/money";
import type { ActivityType, Id, Member } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

export const ACTIVITY_TYPE: Record<string, ActivityType> = {
  expense_added: "expense_added", expense_updated: "expense_edited", expense_deleted: "expense_deleted",
  expense_restored: "expense_restored", settlement_added: "settlement_added", settlement_deleted: "settlement_deleted",
  partner_joined: "partner_joined", rule_changed: "split_changed", settings_changed: "split_changed",
  budget_alert: "budget_set", partner_left: "partner_joined", bill_due: "bill_due", bill_reminder: "bill_reminder", settle_reminder: "settle_reminder",
};

function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
}

export function describeActivity(a: Row, members: Member[], cats: Map<Id, string>): { summary: string; detail?: string } {
  const name = (id: Id | null) => members.find((m) => m.id === id)?.name ?? "Someone";
  const who = a.actor_member_id ? name(a.actor_member_id) : "The app";
  const d = (a.diff ?? {}) as Row;
  const thing = (title: string | null | undefined, catId?: Id) => title || (catId && cats.get(catId)) || "an expense";
  const money = (m: unknown) => formatMoney(Number(m ?? 0));
  switch (a.type) {
    case "expense_added":
      return { summary: `${who} added ${thing(d.title, d.category_id)}, ${money(d.amount_minor)}` };
    case "expense_deleted":
      return { summary: `${who} deleted ${thing(d.title)}, ${money(d.amount_minor)}` };
    case "expense_restored":
      return { summary: `${who} restored ${thing(d.title)}, ${money(d.amount_minor)}` };
    case "expense_updated": {
      if (d.moved_to_private) return { summary: `${who} made an expense private`, detail: "It's no longer in your shared view." };
      const parts: string[] = [];
      if (d.amount_minor) parts.push(`${money(d.amount_minor[0])} → ${money(d.amount_minor[1])}`);
      if (d.title) parts.push(`name: ${d.title[1] ?? "none"}`);
      if (d.category_id) parts.push(`category: ${cats.get(d.category_id[1]) ?? "changed"}`);
      if (d.paid_by) parts.push(`paid by ${name(d.paid_by[1])}`);
      if (d.spent_on) parts.push(`date: ${d.spent_on[1]}`);
      if (d.split_kind) parts.push("split changed");
      if (d.scope) parts.push(d.scope[1] === "personal" ? "moved to personal" : "moved to shared");
      if (d.note) parts.push("note changed");
      return { summary: `${who} edited an expense`, detail: parts.join(" · ") || undefined };
    }
    case "settlement_added":
      return { summary: `${name(d.from)} paid ${name(d.to)} ${money(d.amount_minor)}`, detail: `Recorded by ${who}` };
    case "settlement_deleted":
      return { summary: `${who} removed a payment of ${money(d.amount_minor)}` };
    case "rule_changed": {
      const [m1, m2] = [...members].sort((x, y) => x.slot - y.slot);
      const text = d.mode === "tracking_only" ? "tracking only" : `${m1.name} ${d.slot1_bps / 100}% · ${m2.name} ${(10000 - d.slot1_bps) / 100}%`;
      return { summary: `${who} changed the split to ${text}`, detail: `Applies from ${d.effective_from}. Past expenses stay as they were.` };
    }
    case "settings_changed":
      if ("personal_space_enabled" in d) {
        return {
          summary: `${who} turned ${d.personal_space_enabled ? "on" : "off"} private expenses`,
          detail: d.personal_space_enabled ? "Each of you can now keep some personal expenses to yourself." : "Expenses already private stay private.",
        };
      }
      return { summary: `${who} changed your settings` };
    case "budget_alert":
      return {
        summary: `${d.threshold}% of the ${d.category_id ? (cats.get(d.category_id) ?? "category") + " " : "monthly "}budget used`,
        detail: `${money(d.spent_minor)} of ${money(d.amount_minor)} this month`,
      };
    case "bill_due":
      return { summary: `${d.title || "A repeating cost"} is due today, ${money(d.amount_minor)}`, detail: "Add it when it's paid. It wasn't added automatically." };
    case "bill_reminder":
      return { summary: `${d.title || "A repeating cost"} is due on ${shortDate(d.due_on)}`, detail: `${money(d.amount_minor)}. Coming up soon.` };
    case "settle_reminder": {
      const pays = d.from_member_id ? name(d.from_member_id) : "One of you";
      return { summary: `Time to settle up: ${pays} owes ${name(d.to_member_id)} ${money(d.amount_minor)}`, detail: "This settle period ends today. Open Balance to record it." };
    }
    case "weekly_summary": {
      const week = Number(d.week_total_minor ?? 0), usual = Number(d.usual_week_minor ?? 0);
      const vs = !usual ? "" : week > usual ? `, ${money(week - usual)} more than usual` : week < usual ? `, ${money(usual - week)} less than usual` : ", about usual";
      return { summary: `Last week you two spent ${money(week)}${vs}`, detail: "Open Insights for where it went." };
    }
    case "partner_joined":
      return { summary: `${d.display_name ?? who} joined`, detail: "You're both in. Everything you add now shows up for both of you." };
    case "partner_left":
      return { summary: `${who} unlinked your shared space` };
    default:
      return { summary: `${who} made a change` };
  }
}

