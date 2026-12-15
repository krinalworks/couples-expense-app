// Screenshots for replica-diff, only with SHOTS=1. Not part of the normal run.
import { addDays, today } from "@/lib/dates";
import { admin, couple, must, phoneFor, test } from "./fixtures";

test.skip(!process.env.SHOTS, "screenshots only");

test("shots S24 S25 S09-repeat", async ({ browser, baseURL }) => {
  const c = await couple();
  const mk = async (p: Record<string, unknown>) => must(await c.a.sb.rpc("save_recurring_rule", { p: { couple_id: c.id, paid_by: c.a.memberId, frequency: "monthly", anchor_on: addDays(today(), 5), ...p } }));
  await mk({ title: "Flat rent", amount_minor: 2800000, category_id: c.cat("rent"), remind_days_before: 3 });
  await mk({ title: "Wi-Fi", amount_minor: 99900, category_id: c.cat("utilities"), anchor_on: addDays(today(), 2) });
  await mk({ title: "Streaming", amount_minor: 64900, category_id: c.cat("subscriptions"), paid_by: c.b.memberId, auto_post: false });
  const gym = await mk({ title: "Gym membership for both of us, the yearly plan with the pool", amount_minor: 2400000, category_id: c.cat("health"), frequency: "yearly" });
  must(await c.a.sb.rpc("set_recurring_paused", { p_id: gym.id, p_paused: true }));
  for (const [w, suffix] of [[390, ""], [1440, "-wide"]] as const) {
    const p = await phoneFor(browser, c.a, baseURL!);
    await p.setViewportSize({ width: w, height: 900 });
    await p.goto("/plan/recurring");
    await p.getByRole("link", { name: /Flat rent/ }).waitFor();
    await p.screenshot({ path: `replica/clone-screens/S24${suffix}.png`, fullPage: true });
    await p.getByRole("link", { name: /Flat rent/ }).click();
    await p.getByLabel("Name").waitFor();
    await p.screenshot({ path: `replica/clone-screens/S25${suffix}.png`, fullPage: true });
  }
  const p = await phoneFor(browser, c.a, baseURL!);
  await p.goto("/add");
  await p.getByRole("switch", { name: /Repeat every month/ }).click();
  await p.screenshot({ path: "replica/clone-screens/S09-repeat.png", fullPage: true });
  const fresh = await couple(["Meera", "Kabir"]);
  const q = await phoneFor(browser, fresh.a, baseURL!);
  await q.goto("/plan/recurring");
  await q.getByText("Nothing repeats yet").waitFor();
  await q.screenshot({ path: "replica/clone-screens/S24-empty.png" });
  must(await admin.from("entitlement_grants").delete().eq("couple_id", fresh.id));
  await q.reload();
  await q.getByText("Repeating costs come with Premium").waitFor();
  await q.screenshot({ path: "replica/clone-screens/S24-free.png" });
});
