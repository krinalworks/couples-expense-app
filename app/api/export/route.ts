// GET /api/export?format=csv|json
// Everything the caller can see in their couple, read as them (row level
// security applies, so a partner's private expenses are never included).
// Free on every plan: your data is always yours to take.

import { z } from "zod";
import { BRAND } from "@/lib/brand";
import { problem, sameOrigin } from "@/lib/server/http";
import { memberOrProblem } from "@/lib/server/couple";
import { currentUser } from "@/lib/supabase/server";

const Query = z.object({ format: z.enum(["csv", "json"]).default("csv") });

// A cell that starts with = + - @ could run as a formula in a spreadsheet.
const cell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>) {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

type Rows = Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
type Dump = { couple: Record<string, unknown>; members: Rows; categories: Rows; expenses: Rows; expense_shares: Rows; settlements: Rows; budgets: Rows };

export async function GET(req: Request) {
  const q = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!q.success) return problem(400, "format must be csv or json");
  if (new URL(req.url).searchParams.get("closed") === "1") {
    // S35: the copy of a shared space that was unlinked in the last 30 days.
    if (!sameOrigin(req)) return problem(403, "Not allowed.");
    const me = await currentUser();
    if (!me) return problem(401, "Please sign in again.");
    const { data, error } = await me.sb.rpc("closed_couple_export");
    if (error) return problem(error.code === "PT404" ? 404 : 500, error.code === "PT404" ? "There's no closed shared space to download." : "Couldn't read your data. Try again.");
    return respond(data as Dump, q.data.format);
  }
  const who = await memberOrProblem(req);
  if (who instanceof Response) return who;
  const { sb, coupleId } = who;

  const [couple, members, categories, expenses, shares, settlements, budgets] = await Promise.all([
    sb.from("couples").select("name, base_currency, timezone, created_at").eq("id", coupleId).single(),
    sb.from("members").select("id, slot, display_name, joined_at").eq("couple_id", coupleId).order("slot"),
    sb.from("categories").select("id, name, kind, archived_at").eq("couple_id", coupleId).order("sort"),
    all((a, b) => sb.from("expenses").select("id, spent_on, title, note, amount_minor, currency, category_id, paid_by, scope, is_private, split_kind, deleted_at, created_at")
      .eq("couple_id", coupleId).is("deleted_at", null).order("spent_on").order("id").range(a, b)),
    all((a, b) => sb.from("expense_shares").select("expense_id, member_id, paid_minor, owed_minor").eq("couple_id", coupleId).order("expense_id").range(a, b)),
    all((a, b) => sb.from("settlements").select("settled_on, from_member_id, to_member_id, amount_minor, method, note").eq("couple_id", coupleId).is("deleted_at", null).order("settled_on").range(a, b)),
    sb.from("budgets").select("category_id, amount_minor, starts_month, ends_month").eq("couple_id", coupleId),
  ]);
  if (couple.error || members.error || categories.error || budgets.error) return problem(500, "Couldn't read your data. Try again.");
  return respond({ couple: couple.data, members: members.data!, categories: categories.data!, expenses, expense_shares: shares, settlements, budgets: budgets.data! }, q.data.format);
}

function respond(d: Dump, format: "csv" | "json") {
  const { members, categories, expenses, expense_shares: shares, settlements } = d;

  // The file is named by the couple's own date, not the server's (UTC).
  const tz = (d.couple as { timezone?: string } | null)?.timezone ?? "Asia/Kolkata";
  const stamp = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const headers = (type: string, ext: string) => ({
    "content-type": type, "cache-control": "no-store",
    "content-disposition": `attachment; filename="${BRAND.slug}-${stamp}.${ext}"`,
  });

  if (format === "json") {
    const body = { exported_at: new Date().toISOString(), ...d };
    return new Response(JSON.stringify(body, null, 2), { headers: headers("application/json", "json") });
  }

  const name = new Map(members.map((m) => [m.id, m.display_name]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const owed = new Map<string, Map<string, number>>();
  for (const s of shares) {
    if (!owed.has(s.expense_id)) owed.set(s.expense_id, new Map());
    owed.get(s.expense_id)!.set(s.member_id, Number(s.owed_minor));
  }
  const [m1, m2] = members;
  const rows = [["Date", "Name", "Category", "Amount", "Currency", "Paid by", "Shared or personal", `${m1.display_name}'s share`, `${m2.display_name}'s share`, "Note"]];
  for (const e of expenses) {
    const o = owed.get(e.id);
    rows.push([e.spent_on, e.title ?? "", cat.get(e.category_id) ?? "", (Number(e.amount_minor) / 100).toFixed(2), e.currency, name.get(e.paid_by) ?? "",
      e.scope, o ? (o.get(m1.id)! / 100).toFixed(2) : "", o ? (o.get(m2.id)! / 100).toFixed(2) : "", e.note ?? ""]);
  }
  rows.push([]);
  rows.push(["Payments between you"]);
  rows.push(["Date", "From", "To", "Amount", "Method", "Note"]);
  for (const s of settlements) rows.push([s.settled_on, name.get(s.from_member_id) ?? "", name.get(s.to_member_id) ?? "", (Number(s.amount_minor) / 100).toFixed(2), s.method, s.note ?? ""]);
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
  return new Response(csv, { headers: headers("text/csv; charset=utf-8", "csv") });
}
