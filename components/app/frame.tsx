"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { api } from "@/lib/data";
import { useCouple, useLive, useMounted } from "@/lib/data/hooks";
import { TabBar } from "@/components/ui/nav";
import { useTrackScreens } from "@/lib/nav";
import { ScreenSkeleton } from "./screen";

/** Signed-in, in-a-couple area. Sends everyone else to the right place. */
export function MainFrame({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const router = useRouter();
  const couple = useCouple();
  const signedIn = mounted && !!api.getSession();
  useEffect(() => {
    if (!mounted) return;
    if (!signedIn) router.replace("/welcome");
    else if (!couple.loading && !couple.data) router.replace("/setup/profile");
  }, [mounted, signedIn, couple.loading, couple.data, router]);
  if (!mounted || couple.loading || !couple.data) return <ScreenSkeleton />;
  return <>{children}</>;
}

/** Counts screens shown, so Back knows whether there's an app screen to return to. */
export function ScreenTracker() {
  useTrackScreens();
  return null;
}

export function MainTabs() {
  const path = usePathname();
  const active = path.startsWith("/expenses") ? "expenses" : path.startsWith("/insights") ? "insights" : path.startsWith("/plan") ? "plan" : path.startsWith("/home") ? "home" : "";
  const unread = useLive(async () => (api.getSession() && (await api.myCouple()) ? (await api.listActivity()).filter((a) => a.unread).length : 0));
  const show = ["home", "expenses", "insights", "plan"].includes(active) && !/^\/expenses\/./.test(path);
  if (!show) return null;
  return <TabBar active={active} addHref="/add" badges={unread.data ? { home: unread.data } : {}} />;
}
