"use client";

import { Share, Smartphone } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Banner, Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/overlay";
import { api } from "@/lib/data";

/** Registers the service worker. Off in development, where it would serve stale code. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
      // No service worker (private mode, old browser): the app still works online.
    });
  }, []);
  return null;
}

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Chrome and Android fire this once, early; keep it until the card asks for it.
let deferred: InstallEvent | null = null;
const subs = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    subs.forEach((s) => s());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    subs.forEach((s) => s());
  });
}
const sub = (fn: () => void) => (subs.add(fn), () => void subs.delete(fn));

export const INSTALL_DISMISSED = "couples:install-dismissed";
const DISMISSED = INSTALL_DISMISSED;
export const installed = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

/**
 * "Add to your home screen", on Home, until it's installed or dismissed.
 * Android and desktop Chrome get a button; iPhone gets the two taps to do,
 * since Safari has no install button. On iPhone it matters most: Safari may
 * clear a website's saved data after a week unused, but not an installed app's,
 * and notifications only work once it's installed.
 */
export function InstallCard() {
  const canPrompt = useSyncExternalStore(sub, () => !!deferred, () => false);
  const [state, setState] = useState<"hidden" | "ios" | "prompt" | "other">("hidden");

  useEffect(() => {
    if (installed() || localStorage.getItem(DISMISSED)) return;
    // Reading browser-only facts once, after the first render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setState(isIos() ? "ios" : "other");
  }, []);

  const dismiss = () => {
    localStorage.setItem(DISMISSED, new Date().toISOString());
    setState("hidden");
  };
  const show = state === "ios" || (state === "other" && canPrompt);
  if (!show) return null;

  if (state === "ios") {
    return (
      <Banner icon={Smartphone} onDismiss={dismiss}>
        <p className="font-semibold">Add it to your Home Screen</p>
        <p className="mt-0.5">
          Tap <Share aria-label="Share" className="inline size-4 align-text-bottom" /> in Safari, then <span className="font-semibold">Add to Home Screen</span>.
          It opens like an app, works offline and can notify you.
        </p>
      </Banner>
    );
  }
  return (
    <Banner icon={Smartphone} onDismiss={dismiss}
      action={
        <Button size="sm" onClick={async () => {
          const e = deferred;
          if (!e) return;
          await e.prompt();
          const { outcome } = await e.userChoice;
          deferred = null;
          if (outcome === "accepted") setState("hidden");
          subs.forEach((s) => s());
        }}>Install the app</Button>
      }>
      <p className="font-semibold">Install it on this phone</p>
      <p className="mt-0.5">Opens from your home screen, works without signal and can notify you.</p>
    </Banner>
  );
}

/* ------------------------------------------------- message across a reload --- */

const FLASH = "couples:flash";
interface FlashMessage { text: string; undoDeleteId?: string }

/** Show a message on the next screen, even if getting there reloads the page (offline). */
export function flash(m: FlashMessage) {
  sessionStorage.setItem(FLASH, JSON.stringify(m));
}

/** Shows a message left by flash() once, then forgets it. Lives in the root layout. */
export function Flash() {
  const toast = useToast();
  useEffect(() => {
    const raw = sessionStorage.getItem(FLASH);
    if (!raw) return;
    sessionStorage.removeItem(FLASH);
    try {
      const m = JSON.parse(raw) as FlashMessage;
      toast({ text: m.text, tone: "success", undo: m.undoDeleteId ? () => { void api.deleteExpense(m.undoDeleteId!); } : undefined });
    } catch {
      /* a broken message is not worth an error */
    }
  }, [toast]);
  return null;
}
