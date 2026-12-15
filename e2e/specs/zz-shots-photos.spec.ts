// Screenshots of the photo picker (S03, S28), only with SHOTS=1.
import { couple, phoneFor, test } from "./fixtures";

test.skip(!process.env.SHOTS, "screenshots only");

// A soft two-tone stand-in photo, drawn in the page so no image file is needed.
const fake = () => {
  const c = document.createElement("canvas");
  c.width = 800; c.height = 800;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 800, 800);
  grad.addColorStop(0, "#f2b880"); grad.addColorStop(1, "#7a4fd0");
  g.fillStyle = grad; g.fillRect(0, 0, 800, 800);
  g.fillStyle = "rgba(255,255,255,.8)"; g.beginPath(); g.arc(400, 330, 150, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(400, 760, 290, 230, 0, 0, Math.PI * 2); g.fill();
  return c.toDataURL("image/png");
};

test("shots S28 S03 photos", async ({ browser, baseURL }) => {
  const c = await couple();
  for (const [w, suffix] of [[390, ""], [1440, "-wide"]] as const) {
    const p = await phoneFor(browser, c.a, baseURL!);
    await p.setViewportSize({ width: w, height: 900 });
    await p.goto("/settings/profile");
    if (!suffix) await p.screenshot({ path: "replica/clone-screens/S28-no-photo.png" });
    if (!suffix) {
      const url = await p.evaluate(fake);
      await p.getByTestId("photo-input").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: Buffer.from(url.split(",")[1], "base64") });
      await p.getByRole("button", { name: "Change photo" }).waitFor();
      await p.waitForTimeout(500);
    }
    await p.screenshot({ path: `replica/clone-screens/S28${suffix}.png`, fullPage: true });
  }
});
