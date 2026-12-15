// The one import screens use. With NEXT_PUBLIC_SUPABASE_URL and
// NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY set, it's the real Supabase backend;
// without them, the in-browser demo (sample data, no accounts).

import { demo } from "./demo";
import { withOffline } from "./offline";
import { supabaseApi } from "./supabase";
import { supabaseConfigured } from "@/lib/supabase/client";

export type Api = typeof demo;
export const api: Api = supabaseConfigured ? withOffline(supabaseApi as unknown as Api) : demo;
export * from "./types";
