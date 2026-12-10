// POST /api/account/delete  {confirm: "DELETE"}
// Deletes the caller's account for real: cancels a subscription they pay
// for, closes the shared space for both partners (purged after 30 days, so
// the partner can download their copy), deletes uploaded files and the
// login. Required by Apple for apps with sign-up, and by India's DPDP Act.

import { z } from "zod";
import { body, json, problem, sameOrigin } from "@/lib/server/http";
import { cancelSubscription, razorpayConfigured } from "@/lib/server/razorpay";
import { adminClient, currentUser } from "@/lib/supabase/server";

const Input = z.object({ confirm: z.literal("DELETE") }).strict();

export async function POST(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Not allowed.");
  const me = await currentUser();
  if (!me) return problem(401, "Please sign in again.");
  const input = await body(req, Input);
  if (input instanceof Response) return input;
  const admin = adminClient();
  const uid = me.user.id;

  // 1. Stop billing this person now.
  const { data: subs } = await admin.from("subscriptions").select("id, provider_subscription_id, status")
    .eq("purchased_by", uid).eq("provider", "razorpay").in("status", ["created", "authenticated", "active", "pending", "halted"]);
  for (const s of subs ?? []) {
    if (!razorpayConfigured()) return problem(503, "Cancel your subscription first, then delete your account.");
    await cancelSubscription(s.provider_subscription_id, false);
    await admin.from("subscriptions").update({ status: "cancelled" }).eq("id", s.id);
  }

  // 2. Close the couple, 3. remove this person's photo, 4. delete the login.
  const { data: m } = await admin.from("members").select("couple_id, avatar_path").eq("user_id", uid).is("left_at", null).maybeSingle();
  const { error: prepErr } = await admin.rpc("prepare_account_deletion", { p_user: uid });
  if (prepErr) return problem(500, "Couldn't delete your account. Try again.");
  if (m?.avatar_path) await admin.storage.from("avatars").remove([m.avatar_path]);
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return problem(500, "Couldn't delete your account. Try again.");
  await me.sb.auth.signOut({ scope: "local" }).catch(() => {});
  return json({ ok: true, coupleClosed: !!m });
}
