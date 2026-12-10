// POST /api/webhooks/razorpay
// Razorpay subscription events. The signature (HMAC-SHA256 of the raw body
// with the webhook secret) is checked before anything is read. Each event is
// stored once in billing_events (unique on provider + event id), so
// Razorpay's retries do nothing. Subscription status lives in the database,
// and only this route and the daily reconcile job change it.

import { z } from "zod";
import { hmacHex, json, problem, sameSecret } from "@/lib/server/http";
import { STATUSES } from "@/lib/server/razorpay";
import { adminClient } from "@/lib/supabase/server";

const Event = z.object({
  event: z.string().max(100),
  created_at: z.number().int(),
  payload: z.object({
    subscription: z.object({
      entity: z.object({
        id: z.string().max(100),
        plan_id: z.string().max(100).optional(),
        status: z.enum(STATUSES),
        current_end: z.number().int().nullable().optional(),
        notes: z.union([z.record(z.string(), z.string()), z.array(z.unknown())]).optional(),
      }),
    }).optional(),
  }),
});

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return problem(503, "Webhook not configured.");
  const raw = await req.text();
  if (raw.length > 100_000) return problem(413, "Too large.");
  if (!sameSecret(req.headers.get("x-razorpay-signature"), hmacHex(secret, raw))) return problem(401, "Bad signature.");

  let parsed: z.infer<typeof Event>;
  try {
    parsed = Event.parse(JSON.parse(raw));
  } catch {
    return json({ ignored: "unrecognised payload" });
  }
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${parsed.event}:${parsed.created_at}:${parsed.payload.subscription?.entity.id ?? ""}`;

  const admin = adminClient();
  const { data: fresh, error: logErr } = await admin.from("billing_events")
    .upsert({ provider: "razorpay", event_id: eventId, event_type: parsed.event, payload: JSON.parse(raw) },
      { onConflict: "provider,event_id", ignoreDuplicates: true })
    .select("id");
  if (logErr) return problem(500, "Try again.");
  if (!fresh?.length) return json({ duplicate: true });          // seen before: done

  let error: string | null = null;
  const sub = parsed.payload.subscription?.entity;
  if (parsed.event.startsWith("subscription.") && sub) {
    const at = new Date(parsed.created_at * 1000).toISOString();
    const fields = {
      status: sub.status,
      current_period_end: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
      last_event_at: at,
    };
    const { data: existing } = await admin.from("subscriptions").select("id, last_event_at")
      .eq("provider", "razorpay").eq("provider_subscription_id", sub.id).maybeSingle();
    if (existing) {
      // Events can arrive out of order: never let an older one overwrite a newer state.
      if (!existing.last_event_at || existing.last_event_at <= at) {
        const r = await admin.from("subscriptions").update(fields).eq("id", existing.id);
        error = r.error?.message ?? null;
      }
    } else {
      const notes = Array.isArray(sub.notes) ? {} : sub.notes ?? {};
      const couple = z.uuid().safeParse(notes.couple_id);
      if (couple.success) {
        const r = await admin.from("subscriptions").insert({
          couple_id: couple.data, provider: "razorpay", provider_subscription_id: sub.id, plan_code: sub.plan_id ?? "unknown", ...fields,
        });
        error = r.error?.message ?? null;
      } else {
        error = "no couple_id in notes";
      }
    }
  }
  if (error && error !== "no couple_id in notes") {
    // A database hiccup: forget the event so Razorpay's retry processes it.
    await admin.from("billing_events").delete().eq("provider", "razorpay").eq("event_id", eventId);
    return problem(500, "Try again.");
  }
  await admin.from("billing_events").update({ processed_at: new Date().toISOString(), error })
    .eq("provider", "razorpay").eq("event_id", eventId);
  return json({ ok: true });
}
