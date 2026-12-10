// POST /api/billing/cancel  (no body)
// One click: cancels the couple's subscription at the end of the paid
// period. Either partner can cancel, whoever paid. Premium stays until then.

import { z } from "zod";
import { body, json, problem } from "@/lib/server/http";
import { memberOrProblem } from "@/lib/server/couple";
import { cancelSubscription, razorpayConfigured } from "@/lib/server/razorpay";
import { adminClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  const who = await memberOrProblem(req);
  if (who instanceof Response) return who;
  const input = await body(req, z.object({}).strict());
  if (input instanceof Response) return input;
  if (!razorpayConfigured()) return problem(503, "Payments aren't set up yet.");

  const admin = adminClient();
  const { data: subs } = await admin.from("subscriptions").select("id, provider_subscription_id, status")
    .eq("couple_id", who.coupleId).eq("provider", "razorpay").in("status", ["created", "authenticated", "active", "pending", "halted"]);
  if (!subs?.length) return problem(404, "There's no subscription to cancel.");

  for (const s of subs) {
    // A checkout that was never paid is cancelled now; a paid one at the end of its period.
    const r = await cancelSubscription(s.provider_subscription_id, s.status === "active");
    await admin.from("subscriptions").update({ status: r.status === "cancelled" ? "cancelled" : s.status }).eq("id", s.id);
  }
  return json({ ok: true });
}
