"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";

// How many screens this tab has shown since the app loaded. When it's 1, the
// screen was opened straight from a link or a notification, and the browser's
// back would leave the app.
let screensSeen = 0;
let lastPath: string | null = null;

/** Counts screens. Mount once, in the app's root layout. */
export function useTrackScreens() {
  const path = usePathname();
  useEffect(() => {
    if (path !== lastPath) {
      lastPath = path;
      screensSeen++;
    }
  }, [path]);
}

/** Back within the app, or to `fallback` when there's nothing in the app to go back to. */
export function useGoBack(fallback = "/home") {
  const router = useRouter();
  return useCallback(() => {
    if (screensSeen > 1) router.back();
    else router.replace(fallback);
  }, [router, fallback]);
}
