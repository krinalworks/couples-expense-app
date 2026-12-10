// GET /api/cron/daily  (Vercel Cron, with Authorization: Bearer CRON_SECRET)
// 1. Reconcile live subscriptions with Razorpay, in case a webhook was missed.
// 2. Remove storage folders of couples the database has purged.
// 3. Drop push endpoints that keep failing.
// Each step is safe to run twice; failures are reported, not fatal.

import { json, problem, sameSecret } from "@/lib/server/http";
import { fetchSubscription, razorpayConfigured } from "@/lib/server/razorpay";
import { adminClient } from "@/lib/supabase/server";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !sameSecret(req.headers.get("authorization"), `Bearer ${secret}`)) return problem(401, "Not allowed.");
  const admin = adminClient();
  const report: Record<string, unknown> = {};

  // 1
  if (razorpayConfigured()) {
    const { data: subs } = await admin.from("subscriptions").select("id, provider_subscription_id, status")
      .eq("provider", "razorpay").in("status", ["created", "authenticated", "active", "pending", "halted"]).limit(500);
    let updated = 0;
    const failed: string[] = [];
    for (const s of subs ?? []) {
      try {
        const r = await fetchSubscription(s.provider_subscription_id);
        if (r.status !== s.status) {
          await admin.from("subscriptions").update({
            status: r.status, current_period_end: r.current_end ? new Date(r.current_end * 1000).toISOString() : null,
            last_event_at: new Date().toISOString(),
          }).eq("id", s.id);
          updated++;
        }
      } catch (e) {
        failed.push(`${s.id}: ${(e as Error).message}`);
      }
    }
    report.subscriptions = { checked: subs?.length ?? 0, updated, failed };
  }

  // 2
  for (const bucket of ["avatars", "receipts"]) {
    const { data: folders } = await admin.storage.from(bucket).list("", { limit: 1000 });
    const ids = (folders ?? []).map((f) => f.name).filter((n) => /^[0-9a-f-]{36}$/.test(n));
    if (!ids.length) continue;
    const { data: alive } = await admin.from("couples").select("id").in("id", ids);
    const gone = ids.filter((id) => !alive?.some((c) => c.id === id));
    let removed = 0;
    for (const id of gone) {
      const { data: files } = await admin.storage.from(bucket).list(id, { limit: 1000 });
      const paths: string[] = [];
      for (const f of files ?? []) {
        if (f.id) paths.push(`${id}/${f.name}`);
        else {
          const { data: inner } = await admin.storage.from(bucket).list(`${id}/${f.name}`, { limit: 1000 });
          paths.push(...(inner ?? []).map((x) => `${id}/${f.name}/${x.name}`));
        }
      }
      if (paths.length) await admin.storage.from(bucket).remove(paths);
      removed++;
    }
    report[bucket] = { purgedCouples: removed };
  }

  // 3
  const { count } = await admin.from("push_subscriptions").delete({ count: "exact" }).gte("failure_count", 5);
  report.pushEndpointsRemoved = count ?? 0;

  return json({ ok: true, ...report });
}
