// Screenshots of S14 (date range), S16 (date), S29 (settle period,
// currency), S35 (unlink) and the closed-space note. Only with SHOTS=1.
import { couple, phoneFor, test } from "./fixtures";

test.skip(!process.env.SHOTS, "screenshots only");

const ist = (d = 0) => new Date(Date.now() + d * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

test("shots S14 S16 S29 S35", async ({ browser, baseURL }) => {
  const c = await couple();
  await c.add(c.a, 1840, { spent_on: ist(-3), title: "Big Basket order" });
  await c.add(c.b, 620, { spent_on: ist(-6), title: "Dinner at Toit" });
  for (const [w, suffix] of [[390, ""], [1440, "-wide"]] as const) {
    const p = await phoneFor(browser, c.a, baseURL!);
    await p.setViewportSize({ width: w, height: 900 });
    await p.goto("/expenses");
    await p.getByRole("button", { name: "Filters" }).click();
    await p.getByRole("button", { name: "Pick dates" }).or(p.getByRole("radio", { name: "Pick dates" })).first().click();
    await p.getByRole("textbox", { name: "From", exact: true }).fill(ist(-7));
    await p.waitForTimeout(300);
    await p.screenshot({ path: `replica/clone-screens/S14-dates${suffix}.png` });
    await p.getByRole("button", { name: "Show results" }).click();
    await p.waitForTimeout(400);
    await p.screenshot({ path: `replica/clone-screens/S13-range${suffix}.png` });
    await p.goto("/balance/settle");
    await p.getByLabel("When").waitFor();
    await p.screenshot({ path: `replica/clone-screens/S16${suffix}.png`, fullPage: true });
    await p.goto("/settings/couple");
    await p.getByText("Twice a month").click();
    await p.screenshot({ path: `replica/clone-screens/S29${suffix}.png`, fullPage: true });
    await p.goto("/settings/unlink");
    await p.getByText("What happens").waitFor();
    await p.screenshot({ path: `replica/clone-screens/S35${suffix}.png`, fullPage: true });
  }
  const p = await phoneFor(browser, c.a, baseURL!);
  await p.setViewportSize({ width: 390, height: 900 });
  await p.goto("/settings/unlink");
  await p.getByRole("button", { name: "Unlink from Aarav" }).click();
  await p.getByRole("alertdialog").getByRole("textbox").fill("unlink");
  await p.screenshot({ path: "replica/clone-screens/S35-confirm.png" });
  await p.getByRole("alertdialog").getByRole("button", { name: "Unlink" }).click();
  await p.waitForURL("**/setup/profile");
  await p.getByText(/closed your shared space/).waitFor();
  await p.screenshot({ path: "replica/clone-screens/S03-closed-note.png" });
});
