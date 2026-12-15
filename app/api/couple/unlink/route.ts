// POST /api/couple/unlink  (no body)
// S35: closes the caller's shared space for both partners. Any subscription
// the couple has is cancelled first, so a closed space is never charged again.
// The data is kept read-only for 30 days (each partner can download a copy),
// then the daily cleanup erases it.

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

  const admin = adminClient();
  const { data: subs } = await admin.from("subscriptions").select("id, provider_subscription_id, status")
    .eq("couple_id", who.coupleId).eq("provider", "razorpay").in("status", ["created", "authenticated", "active", "pending", "halted"]);
  for (const s of subs ?? []) {
    if (!razorpayConfigured()) return problem(409, "Cancel your Premium plan first, then unlink.");
    await cancelSubscription(s.provider_subscription_id, false);
    await admin.from("subscriptions").update({ status: "cancelled" }).eq("id", s.id);
  }

  const { error } = await who.sb.rpc("unlink_couple", { p_couple: who.coupleId });
  if (error) return problem(500, "Couldn't unlink. Try again.");
  return json({ ok: true });
}
