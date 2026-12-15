import type { Browser, Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import { admin, axe, couple, expect, keypad, phoneFor, test, visible, type Person } from "./fixtures";

// F17 Install the app and log without signal (architecture 2j, features "offline entry").
//
// How "offline" is made here: Chromium's own offline switch (context.setOffline)
// fails page loads before the service worker can answer, which phones don't do.
// So each test runs its own app server, and losing signal means stopping that
// server and blocking the database host, with navigator.onLine reporting false.
// Coming back online starts the server again on the same address.

const ONLINE_FLAG = `
  Object.defineProperty(Navigator.prototype, "onLine", { configurable: true, get() { return localStorage.getItem("test-offline") !== "1"; } });
`;

class Lab {
  private server?: ChildProcess;
  constructor(readonly port: number) {}
  get url() { return `http://localhost:${this.port}`; }
  async start() {
    this.server = spawn("node_modules/.bin/next", ["start", "-p", String(this.port)], { env: process.env, stdio: "ignore" });
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`${this.url}/welcome`)).ok) return; } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    throw new Error("app server did not start");
  }
  async stop() {
    const s = this.server;
    if (!s || s.exitCode !== null) return;
    await new Promise<void>((r) => { s.once("exit", () => r()); s.kill("SIGTERM"); });
  }
  async phone(browser: Browser, who: Person) {
    const p = await phoneFor(browser, who, this.url);
    await p.context().addInitScript(ONLINE_FLAG);
    if (process.env.DEBUG_OFFLINE) {
      p.on("pageerror", (e) => console.log("PAGEERROR", e.message.slice(0, 200)));
      p.on("console", (m) => console.log("CONSOLE", m.type(), m.text().slice(0, 200)));
      p.on("requestfailed", (r) => console.log("FAILED", r.url().slice(0, 140)));
    }
    return p;
  }
  async offline(p: Page) {
    await this.stop();
    await p.context().route(/127\.0\.0\.1:54321/, (r) => r.abort("internetdisconnected"));
    await p.evaluate(() => { localStorage.setItem("test-offline", "1"); window.dispatchEvent(new Event("offline")); });
  }
  async online(p: Page) {
    await this.start();
    await p.context().unroute(/127\.0\.0\.1:54321/);
    await p.evaluate(() => { localStorage.removeItem("test-offline"); window.dispatchEvent(new Event("online")); });
  }
}
let nextPort = 3300 + (process.pid % 50) * 10;
async function lab() {
  const l = new Lab(nextPort++);
  await l.start();
  return l;
}

async function controlled(p: Page) {
  // The first visit installs the service worker; it then takes over this tab.
  await p.waitForFunction(async () => (await navigator.serviceWorker.ready) && !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  // And it has finished keeping the main screens.
  await p.waitForFunction(async () => !!(await caches.match("/add")) && !!(await caches.match("/home")), null, { timeout: 15000 });
}

const rows = async (coupleId: string, amount: number) =>
  (await admin.from("expenses").select("id").eq("couple_id", coupleId).eq("amount_minor", amount)).data ?? [];

test.describe("F17 installable app and offline logging", () => {
  test("F17-H1 the manifest, icons and service worker are served for installing", async ({ request }) => {
    const m = await request.get("/manifest.webmanifest");
    expect(m.ok()).toBe(true);
    const manifest = await m.json();
    expect(manifest).toMatchObject({ display: "standalone", start_url: "/home" });
    expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const i of manifest.icons) expect((await request.get(i.src)).headers()["content-type"]).toBe("image/png");
    const sw = await request.get("/sw.js");
    expect(sw.ok()).toBe(true);
    expect(sw.headers()["cache-control"]).toContain("no-store");
    const home = await (await request.get("/welcome")).text();
    expect(home).toContain('rel="manifest"');
    expect(home).toContain("apple-touch-icon");
  });

  test("F17-H2 offline: log an expense, it waits on the phone, then syncs once when back online", async ({ browser, baseURL }) => {
    const c = await couple();
    const l = await lab();
    try {
      const priya = await l.phone(browser, c.a);
      const aarav = await phoneFor(browser, c.b, baseURL!);
      await priya.goto("/home");
      await expect(visible(priya, "Spent together this month")).toBeVisible();
      await controlled(priya);
      await priya.goto("/expenses"); // seen once online, so its data is kept for offline
      await expect(visible(priya, "Search expenses").or(priya.getByRole("searchbox")).first()).toBeVisible();
      await priya.goto("/home");
      await expect(visible(priya, "Spent together this month")).toBeVisible();

      await l.offline(priya);
      await priya.goto("/add");
      await expect(visible(priya, "Offline. New expenses save on this phone and sync later.")).toBeVisible();
      await keypad(priya, "275");
      await priya.getByRole("radio", { name: /Groceries/ }).first().click();
      await priya.getByRole("button", { name: "Save", exact: true }).click();
      await expect(visible(priya, /Saved on this phone · ₹275/)).toBeVisible();
      await priya.waitForURL("**/home");
      await expect(visible(priya, "Waiting to sync")).toBeVisible();
      if (process.env.SHOTS) await priya.screenshot({ path: "replica/clone-screens/S08-offline.png" });
      expect(await axe(priya)).toEqual([]);
      expect(await rows(c.id, 27500)).toHaveLength(0);

      // Reopening the app offline still shows it, from the phone.
      await priya.reload();
      await expect(visible(priya, "Waiting to sync")).toBeVisible();
      await priya.goto("/expenses");
      await expect(priya.getByRole("link", { name: /₹275.*waiting to sync/ }).first()).toBeVisible();

      await l.online(priya);
      await expect(visible(priya, "Waiting to sync")).toBeHidden({ timeout: 10000 });
      await expect.poll(async () => (await rows(c.id, 27500)).length, { timeout: 10000 }).toBe(1);
      await aarav.goto("/expenses");
      await expect(aarav.getByRole("link", { name: /₹275/ }).first()).toBeVisible();

      // Coming back to the app again never sends it twice.
      await priya.goto("/home");
      await expect(visible(priya, "Spent together this month")).toBeVisible();
      await priya.waitForTimeout(800);
      expect(await rows(c.id, 27500)).toHaveLength(1);
    } finally {
      await l.stop();
    }
  });

  test("F17-E1 offline: undo removes the waiting expense; editing a saved one says it needs a connection", async ({ browser }) => {
    const c = await couple();
    const saved = await c.add(c.a, 900, { title: "Pharmacy" });
    const l = await lab();
    try {
      const priya = await l.phone(browser, c.a);
      await priya.goto("/home");
      await controlled(priya);
      await expect(visible(priya, "Spent together this month")).toBeVisible();

      await l.offline(priya);
      await priya.goto("/add");
      await keypad(priya, "120");
      await priya.getByRole("radio", { name: /Groceries/ }).first().click();
      await priya.getByRole("button", { name: "Save", exact: true }).click();
      await priya.getByRole("button", { name: "Undo" }).click();
      await expect(visible(priya, "Waiting to sync")).toBeHidden();

      // Signal drops while editing a saved expense: saving says it needs a connection, and nothing changes.
      await l.online(priya);
      await priya.goto(`/expenses/${saved.id}/edit`);
      await expect(priya.getByLabel("Amount in rupees")).toBeVisible();
      await l.offline(priya);
      await keypad(priya, "5");
      await priya.getByRole("button", { name: "Save changes" }).click();
      await expect(visible(priya, /Changes to saved expenses need a connection/)).toBeVisible();

      await l.online(priya);
      await priya.waitForTimeout(800);
      expect(await rows(c.id, 12000)).toHaveLength(0);
      expect((await admin.from("expenses").select("amount_minor").eq("id", saved.id).single()).data?.amount_minor).toBe(90000);
    } finally {
      await l.stop();
    }
  });

  test("F17-E2 a screen never opened online shows the offline page with a way to add", async ({ browser }) => {
    const c = await couple();
    const l = await lab();
    try {
      const priya = await l.phone(browser, c.a);
      await priya.goto("/home");
      await controlled(priya);
      await l.offline(priya);
      await priya.goto("/settings/data");
      await expect(priya.getByRole("heading", { name: "You're offline" })).toBeVisible();
      await expect(priya.getByRole("link", { name: "Add expense" })).toBeVisible();
    } finally {
      await l.stop();
    }
  });
});
