// POST /api/billing/checkout  {plan: "monthly" | "yearly"}
// Creates a Razorpay subscription for the caller's couple and returns what
// Razorpay Checkout needs. The couple id rides in the subscription's notes,
// so the webhook knows whose it is. Refused while one is already live.

import { z } from "zod";
import { body, json, problem } from "@/lib/server/http";
import { memberOrProblem } from "@/lib/server/couple";
import { createSubscription, LIVE, planId, plans, razorpayConfigured } from "@/lib/server/razorpay";
import { adminClient } from "@/lib/supabase/server";

const Input = z.object({ plan: z.enum(["monthly", "yearly"]) }).strict();

export async function POST(req: Request) {
  const who = await memberOrProblem(req);
  if (who instanceof Response) return who;
  const input = await body(req, Input);
  if (input instanceof Response) return input;
  if (!razorpayConfigured()) return problem(503, "Payments aren't set up yet.");
  const plan = planId(input.plan);
  if (!plan) return problem(503, "That plan isn't set up yet.");

  const admin = adminClient();
  const { data: live } = await admin.from("subscriptions").select("id").eq("couple_id", who.coupleId)
    .in("status", LIVE.filter((s) => s !== "created")).limit(1);
  if (live?.length) return problem(409, "You already have Premium. Manage it in Plans.");

  const sub = await createSubscription(plan, plans[input.plan].totalCount, { couple_id: who.coupleId, user_id: who.user.id });
  const { error } = await admin.from("subscriptions").insert({
    couple_id: who.coupleId, provider: "razorpay", provider_subscription_id: sub.id, plan_code: input.plan,
    status: "created", purchased_by: who.user.id,
  });
  if (error) return problem(500, "Couldn't start checkout. Try again.");
  return json({ subscriptionId: sub.id, keyId: process.env.RAZORPAY_KEY_ID });
}
