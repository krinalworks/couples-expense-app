// Profile photos (S03 setup, S28 profile): squared and shrunk on the phone,
// stored in the couple's private folder, shown to the partner, removable,
// and never readable by another couple.
import { deflateSync } from "node:zlib";
import type { Page } from "@playwright/test";
import { admin, axe, codeFor, couple, emailFor, expect, must, phoneFor, test } from "./fixtures";

/** A plain-colour PNG of any size, made here so the test needs no image files. */
function png(w: number, h: number, rgb = [220, 120, 60]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(t));
    return Buffer.concat([len, t, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const choose = (p: Page, name: string, mimeType: string, buffer: Buffer) => p.getByTestId("photo-input").setInputFiles({ name, mimeType, buffer });
const avatarPath = async (memberId: string) => (must(await admin.from("members").select("avatar_path").eq("id", memberId).single()) as { avatar_path: string | null }).avatar_path;

test.describe("profile photos", () => {
  test("S28-H1 add a photo in Profile; it's small and square; the partner sees it", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/profile");
    await expect(p.getByRole("button", { name: "Add a photo" }).first()).toBeVisible();
    expect(await axe(p)).toEqual([]);
    await choose(p, "holiday.png", "image/png", png(1600, 1000));
    await expect(p.getByText("Photo saved", { exact: true })).toBeVisible();
    await expect(p.getByRole("button", { name: "Change photo" })).toBeVisible();

    const path = await avatarPath(c.a.memberId);
    expect(path).toMatch(new RegExp(`^${c.id}/${c.a.memberId}-[0-9a-f-]+\\.(webp|jpg)$`));
    const file = must(await admin.storage.from("avatars").download(path!)) as Blob;
    expect(file.size).toBeLessThan(100_000);
    const size = await p.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch(b64)).blob());
      return [bmp.width, bmp.height];
    }, `data:${file.type};base64,${Buffer.from(await file.arrayBuffer()).toString("base64")}`);
    expect(size).toEqual([512, 512]);

    const e = await c.add(c.a, 640);
    const q = await phoneFor(browser, c.b, baseURL!, watch);
    await q.goto(`/expenses/${e.id}`);   // "Paid by" shows Priya's face
    const img = q.locator('img[src*="/storage/v1/object/sign/avatars/"]').first();
    await expect(img).toBeVisible();
    expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(512);
  });

  test("S28-H2 change, then remove: old files are cleaned up", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/profile");
    await choose(p, "a.png", "image/png", png(600, 600));
    await expect(p.getByRole("button", { name: "Change photo" })).toBeVisible();
    const first = (await avatarPath(c.a.memberId))!;
    await choose(p, "b.png", "image/png", png(700, 900, [40, 90, 200]));
    await expect.poll(() => avatarPath(c.a.memberId)).not.toBe(first);
    const second = (await avatarPath(c.a.memberId))!;
    const files = async () => (must(await admin.storage.from("avatars").list(c.id)) as { name: string }[]).map((f) => `${c.id}/${f.name}`);
    await expect.poll(files).toEqual([second]);
    await p.getByRole("button", { name: "Remove" }).click();
    await expect(p.getByRole("button", { name: "Add a photo" }).first()).toBeVisible();
    expect(await avatarPath(c.a.memberId)).toBeNull();
    await expect.poll(files).toEqual([]);
  });

  test("S28-N1 not a photo: a clear message, nothing saved", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/settings/profile");
    await choose(p, "notes.txt", "text/plain", Buffer.from("hello"));
    await expect(p.getByRole("alert").filter({ hasText: /./ })).toHaveText("Choose a photo (JPG, PNG or WebP).");
    await choose(p, "broken.png", "image/png", Buffer.from("not really a png"));
    await expect(p.getByRole("alert").filter({ hasText: /./ })).toHaveText("Couldn't open that photo. Try a JPG or PNG.");
    expect(await avatarPath(c.a.memberId)).toBeNull();
  });

  test("S28-N2 another couple can't see or borrow a photo", async () => {
    const c = await couple();
    const path = `${c.id}/${c.a.memberId}-test.png`;
    must(await c.a.sb.storage.from("avatars").upload(path, png(10, 10), { contentType: "image/png" }));
    must(await c.a.sb.rpc("update_member", { p: { member_id: c.a.memberId, avatar_path: path } }));
    // Aarav, in the same couple, can read it.
    expect((await c.b.sb.storage.from("avatars").download(path)).error).toBeNull();

    const other = await couple(["Meera", "Kabir"]);
    expect((await other.a.sb.storage.from("avatars").download(path)).data).toBeNull();
    expect((await other.a.sb.storage.from("avatars").createSignedUrl(path, 60)).data).toBeNull();
    // Can't point their own photo at it, or write into Priya's folder.
    expect((await other.a.sb.rpc("update_member", { p: { member_id: other.a.memberId, avatar_path: path } })).error).not.toBeNull();
    expect((await other.a.sb.storage.from("avatars").upload(`${c.id}/sneaky.png`, png(10, 10), { contentType: "image/png" })).error).not.toBeNull();
    // And files that aren't images are refused by the bucket.
    expect((await c.a.sb.storage.from("avatars").upload(`${c.id}/x.txt`, Buffer.from("hi"), { contentType: "text/plain" })).error).not.toBeNull();
  });

  test("S03-H1 a photo picked during setup is saved once the couple exists", async ({ page }) => {
    const email = emailFor("Zoya");
    await page.goto("/welcome");
    await page.getByLabel("Email").fill(email);
    const t = Date.now();
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.waitForURL("**/verify");
    await page.getByLabel(/6-digit code/).fill(await codeFor(email, t));
    await page.waitForURL("**/setup/profile");
    await page.getByLabel("Your name").fill("Zoya");
    await choose(page, "me.png", "image/png", png(900, 1200));
    await expect(page.getByRole("button", { name: "Change photo" })).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Their name").fill("Ishaan");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/split");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/invite");
    const { data } = await admin.from("members").select("display_name, avatar_path").eq("display_name", "Zoya").not("avatar_path", "is", null);
    expect(data?.length).toBeGreaterThan(0);
  });
});
