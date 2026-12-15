"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { CloudOff, WifiOff } from "lucide-react";
import { api } from "@/lib/data";
import { useCouple, useLive, useMounted } from "@/lib/data/hooks";
import { TabBar } from "@/components/ui/nav";
import { useTrackScreens } from "@/lib/nav";
import { ScreenSkeleton } from "./screen";
import { Button, EmptyState } from "@/components/ui/primitives";

function onlineSub(fn: () => void) {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}
/** False while the phone has no connection. */
export const useOnline = () => useSyncExternalStore(onlineSub, () => navigator.onLine, () => true);

function OfflineBar() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-inverse px-4 py-1.5 pt-[max(6px,env(safe-area-inset-top))] text-xs text-on-inverse">
      <WifiOff aria-hidden className="size-3.5 shrink-0" />
      <span>Offline. New expenses save on this phone and sync later.</span>
    </div>
  );
}

/** Signed-in, in-a-couple area. Sends everyone else to the right place. */
export function MainFrame({ children }: { children: ReactNode }) {
  const mounted = useMounted();
  const router = useRouter();
  const couple = useCouple();
  const signedIn = mounted && !!api.getSession();
  useEffect(() => {
    if (!mounted) return;
    if (!signedIn) router.replace("/welcome");
    else if (!couple.loading && couple.data === null) router.replace("/setup/profile");
  }, [mounted, signedIn, couple.loading, couple.data, router]);
  if (mounted && signedIn && couple.error) {
    return (
      <main className="grid min-h-dvh place-items-center px-6">
        <EmptyState icon={CloudOff} title="Can't reach your account" body="Check your connection. Once this phone has opened the app online, it works offline too."
          action={<Button onClick={() => location.reload()}>Try again</Button>} />
      </main>
    );
  }
  if (!mounted || couple.loading || !couple.data) return <ScreenSkeleton />;
  return <><OfflineBar />{children}</>;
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
  const show = ["home", "expenses", "insights", "plan"].includes(active) && !/^\/(expenses|plan)\/./.test(path);
  if (!show) return null;
  return <TabBar active={active} addHref="/add" badges={unread.data ? { home: unread.data } : {}} />;
}
