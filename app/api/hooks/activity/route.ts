// POST /api/hooks/activity  {activity_id}
// Called by the database (pg_net) for every new activity row, with a shared
// secret from Supabase Vault. Sends a Web Push to the partner's devices:
// never to the person who acted, only to the owner for private items, and
// only if their notification settings and quiet hours allow it.

import * as webpush from "web-push";
import { z } from "zod";
import { describeActivity } from "@/lib/data/activity-text";
import type { Member } from "@/lib/data/types";
import { body, json, problem, sameSecret } from "@/lib/server/http";
import { adminClient } from "@/lib/supabase/server";

const Input = z.object({ activity_id: z.number().int().positive() });

const PREF: Record<string, "partner_activity" | "budget_alerts" | "bill_reminders" | "weekly_summary"> = {
  budget_alert: "budget_alerts", bill_due: "bill_reminders", bill_reminder: "bill_reminders", weekly_summary: "weekly_summary", settle_reminder: "bill_reminders",
};

function inQuietHours(start: string | null, end: string | null, tz: string) {
  if (!start || !end) return false;
  const now = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
  const [s, e] = [start.slice(0, 5), end.slice(0, 5)];
  return s <= e ? now >= s && now < e : now >= s || now < e;     // e.g. 22:00–07:00 wraps midnight
}

export async function POST(req: Request) {
  const secret = process.env.PUSH_HOOK_SECRET;
  if (!secret || !sameSecret(req.headers.get("x-hook-secret"), secret)) return problem(401, "Not allowed.");
  const input = await body(req, Input);
  if (input instanceof Response) return input;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return json({ skipped: "push not configured" });
  webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? "mailto:support@example.com", pub, priv);

  const admin = adminClient();
  const { data: a } = await admin.from("activity").select("*").eq("id", input.activity_id).maybeSingle();
  if (!a) return json({ skipped: "no such activity" });
  const [{ data: couple }, { data: ms }, { data: cats }] = await Promise.all([
    admin.from("couples").select("timezone, status").eq("id", a.couple_id).single(),
    admin.from("members").select("*").eq("couple_id", a.couple_id),
    admin.from("categories").select("id, name").eq("couple_id", a.couple_id),
  ]);
  if (!couple || couple.status !== "active" || !ms) return json({ skipped: "couple closed" });
  const members: Member[] = ms.map((r) => ({ id: r.id, coupleId: r.couple_id, userId: r.user_id, slot: r.slot, name: r.display_name, colour: r.colour, joinedAt: r.joined_at }));
  const recipients = ms.filter((m) => m.user_id && !m.left_at && m.id !== a.actor_member_id
    && (!a.visible_to_member_id || m.id === a.visible_to_member_id));
  if (!recipients.length) return json({ sent: 0 });

  const text = describeActivity(a, members, new Map((cats ?? []).map((c) => [c.id, c.name])));
  const payload = JSON.stringify({
    title: text.summary, body: text.detail ?? "",
    url: a.entity_type === "expense" && a.entity_id ? `/expenses/${a.entity_id}` : "/activity",
    tag: `activity-${a.id}`,
  });

  let sent = 0;
  for (const r of recipients) {
    const { data: prefs } = await admin.from("notification_prefs").select("*").eq("user_id", r.user_id).maybeSingle();
    const pref = PREF[a.type] ?? "partner_activity";
    if (prefs && (prefs[pref] === false || inQuietHours(prefs.quiet_start, prefs.quiet_end, couple.timezone))) continue;
    const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", r.user_id);
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } }, payload, { TTL: 60 * 60 * 24 });
        await admin.from("push_subscriptions").update({ failure_count: 0, last_success_at: new Date().toISOString() }).eq("id", s.id);
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);   // device gone
        else await admin.from("push_subscriptions").update({ failure_count: Math.min(32767, s.failure_count + 1) }).eq("id", s.id);
      }
    }
  }
  return json({ sent });
}
