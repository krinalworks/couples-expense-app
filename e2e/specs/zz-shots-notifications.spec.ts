// Screenshots of S31 and the Home nudge, only with SHOTS=1.
import { couple, must, phoneFor, test } from "./fixtures";
import { stubPush } from "./push-stub";

test.skip(!process.env.SHOTS, "screenshots only");

const sub = { endpoint: "https://push.invalid/x", keys: { p256dh: "x", auth: "x" } };

test("shots S31", async ({ browser, baseURL }) => {
  const c = await couple();
  must(await c.a.sb.from("notification_prefs").update({ weekly_summary: false, quiet_start: "22:30", quiet_end: "07:00" }).eq("user_id", c.a.userId));
  for (const [w, suffix] of [[390, ""], [1440, "-wide"]] as const) {
    const p = await phoneFor(browser, c.a, baseURL!);
    await stubPush(p, "granted", sub);
    await p.context().addInitScript((s) => localStorage.setItem("fake-sub", JSON.stringify(s)), sub);
    await p.setViewportSize({ width: w, height: 900 });
    await p.goto("/settings/notifications");
    await p.getByRole("switch", { name: /on this device/ }).waitFor();
    await p.screenshot({ path: `replica/clone-screens/S31${suffix}.png`, fullPage: true });
  }
  const d = await phoneFor(browser, c.a, baseURL!);
  await stubPush(d, "denied", sub);
  await d.goto("/settings/notifications");
  await d.getByText("Notifications are blocked for this app.").waitFor();
  await d.screenshot({ path: "replica/clone-screens/S31-blocked.png" });

  const ios = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1" });
  await ios.addCookies(c.a.cookies.map((k) => ({ ...k, domain: new URL(baseURL!).hostname, path: "/", sameSite: "Lax" as const })));
  const i = await ios.newPage();
  await i.goto("/settings/notifications");
  await i.getByText("On iPhone, add the app to your Home Screen first.").waitFor();
  await i.screenshot({ path: "replica/clone-screens/S31-iphone.png" });

  const h = await phoneFor(browser, c.a, baseURL!);
  await stubPush(h, "default", sub);
  await h.context().addInitScript(() => localStorage.setItem("couples:install-dismissed", "1"));
  await h.setViewportSize({ width: 390, height: 844 });
  await h.goto("/home");
  await h.getByRole("button", { name: "Turn on notifications" }).waitFor();
  await h.screenshot({ path: "replica/clone-screens/S02-push-card.png" });
});
