import "server-only";
import { currentUser } from "@/lib/supabase/server";
import { problem, sameOrigin } from "./http";

/**
 * The signed-in caller and their couple, read through row level security.
 * Returns a Response to send back when the caller isn't allowed.
 */
export async function memberOrProblem(req: Request) {
  if (!sameOrigin(req)) return problem(403, "Not allowed.");
  const me = await currentUser();
  if (!me) return problem(401, "Please sign in again.");
  const { data: m } = await me.sb.from("members").select("id, couple_id").eq("user_id", me.user.id).is("left_at", null).maybeSingle();
  if (!m) return problem(403, "You're not in a couple yet.");
  return { ...me, memberId: m.id as string, coupleId: m.couple_id as string };
}
