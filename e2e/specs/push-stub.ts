import type { Page } from "@playwright/test";

type Sub = { endpoint: string; keys: { p256dh: string; auth: string } };

/** Stands in for the browser's notification permission and push service. */
export async function stubPush(page: Page, permission: "default" | "granted" | "denied", sub: Sub) {
  await page.context().addInitScript(({ permission, sub }) => {
    const w = window as unknown as { __perm: string };
    w.__perm = localStorage.getItem("fake-perm") ?? permission;
    Object.defineProperty(Notification, "permission", { get: () => w.__perm });
    Notification.requestPermission = async () => {
      if (w.__perm === "default") w.__perm = "granted";
      localStorage.setItem("fake-perm", w.__perm);
      return w.__perm as NotificationPermission;
    };
    const make = (j: typeof sub) => ({ endpoint: j.endpoint, toJSON: () => j, unsubscribe: async () => { localStorage.removeItem("fake-sub"); return true; } });
    PushManager.prototype.getSubscription = async function () {
      const j = localStorage.getItem("fake-sub");
      return (j ? make(JSON.parse(j)) : null) as unknown as PushSubscription;
    };
    PushManager.prototype.subscribe = async function () {
      localStorage.setItem("fake-sub", JSON.stringify(sub));
      return make(sub) as unknown as PushSubscription;
    };
  }, { permission, sub });
  return sub;
}

