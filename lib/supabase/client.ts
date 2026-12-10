// The browser's Supabase client. It reads only the public URL and the
// publishable key: every read and write is then limited by the signed-in
// person's row level security, never by anything in this bundle.

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
export const supabaseConfigured = !!(supabaseUrl && supabaseKey);

let client: SupabaseClient | null = null;

export function browserClient(): SupabaseClient {
  if (!supabaseConfigured) throw new Error("Supabase is not configured: set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.");
  client ??= createBrowserClient(supabaseUrl, supabaseKey);
  return client;
}
