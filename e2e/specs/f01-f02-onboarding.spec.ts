// F01 Partner 1 signs up and creates the couple; F02 Partner 2 joins.
import { randomUUID } from "node:crypto";
import { admin, axe, codeFor, couple, emailFor, expect, must, person, phoneFor, test, visible } from "./fixtures";
import type { Page } from "@playwright/test";

async function signInWithEmail(page: Page, email: string) {
  await page.goto("/welcome");
  await page.getByLabel("Email").fill(email);
  const t = Date.now();
  await page.getByRole("button", { name: "Continue with email" }).click();
  await page.waitForURL("**/verify");
  await page.getByLabel(/6-digit code/).fill(await codeFor(email, t));
}

test.describe("F01 sign up and create the couple", () => {
  test("F01-H1 new person signs up, names both, picks a split, skips the invite, lands on Home", async ({ page }) => {
    await signInWithEmail(page, emailFor("meera"));
    await page.waitForURL("**/setup/profile");
    expect(await axe(page)).toEqual([]);
    await page.getByLabel("Your name").fill("Meera");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Their name").fill("Kabir");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/split");
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/invite");
    await expect(page.getByLabel(/^Code:/)).toBeVisible();
    expect(await axe(page)).toEqual([]);
    await page.getByRole("button", { name: "Start without them" }).click();
    await page.waitForURL("**/home");
    await expect(visible(page, "Kabir hasn't joined yet", false)).toBeVisible();
  });

  test("F01-N1 a wrong code is refused with a clear message", async ({ page }) => {
    await page.goto("/welcome");
    await page.getByLabel("Email").fill(emailFor("wrong"));
    await page.getByRole("button", { name: "Continue with email" }).click();
    await page.waitForURL("**/verify");
    await page.getByLabel(/6-digit code/).fill("000000");
    await expect(visible(page, /didn't match/)).toBeVisible();
    expect(page.url()).toContain("/verify");
  });

  test("F01-N2 an invalid email is refused before sending", async ({ page }) => {
    await page.goto("/welcome");
    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Continue with email" }).click();
    // The browser's own email check stops it; nothing is sent.
    expect(await page.getByLabel("Email").evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    await page.waitForTimeout(500);
    expect(page.url()).toContain("/welcome");
  });

  test("F01-E1 empty name can't continue; long and emoji names are kept", async ({ page }) => {
    await signInWithEmail(page, emailFor("emoji"));
    await page.waitForURL("**/setup/profile");
    const next = page.getByRole("button", { name: "Next" });
    await page.getByLabel("Your name").fill("   ");
    await next.click();
    await expect(visible(page, "Add the name your partner calls you.")).toBeVisible();
    expect(page.url()).toContain("/setup/profile");
    await page.getByLabel("Your name").fill("Zoë 🌸 Ñandú-Ramírez");
    await next.click();
    await page.getByLabel("Their name").fill("A".repeat(60));
    expect((await page.getByLabel("Their name").inputValue()).length).toBeLessThanOrEqual(40);
    await page.getByLabel("Their name").fill("José 🚀");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/split");
    await page.getByRole("button", { name: "Next" }).filter({ visible: true }).click();
    await page.waitForURL("**/setup/invite");
    await page.getByRole("button", { name: "Start without them" }).click();
    await page.waitForURL("**/home");
    await expect(visible(page, "Zoë 🌸 Ñandú-Ramírez & José 🚀", false)).toBeVisible();
  });

  test("F01-E2 refresh in the middle of setup keeps you in setup, not lost", async ({ page }) => {
    await signInWithEmail(page, emailFor("refresh"));
    await page.waitForURL("**/setup/profile");
    await page.getByLabel("Your name").fill("Ira");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/partner");
    await page.reload();
    await expect(page.getByLabel("Their name")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/setup\/profile/);
    await expect(page.getByLabel("Your name")).toHaveValue("Ira");
  });

  test("F01-E3 by income with one income empty can't continue", async ({ page }) => {
    const email = emailFor("income");
    await signInWithEmail(page, email);
    await page.waitForURL("**/setup/profile");
    await page.getByLabel("Your name").fill("Ana");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Their name").fill("Ben");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/split");
    await page.getByText(/income/i).filter({ visible: true }).first().click();
    await page.getByLabel(/Ana's monthly income/).fill("80000");
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.getByLabel(/Ben's monthly income/).fill("20000");
    await page.getByRole("button", { name: "Next" }).click();
    await page.waitForURL("**/setup/invite");
    const users = (await admin.auth.admin.listUsers({ perPage: 1000 })).data.users;
    const uid = users.find((u) => u.email === email)!.id;
    const { data: m } = await admin.from("members").select("couple_id").eq("user_id", uid).single();
    const { data } = await admin.from("split_rules").select("mode, slot1_bps").eq("couple_id", m!.couple_id).order("effective_from", { ascending: false }).limit(1).single();
    expect(data).toEqual({ mode: "income", slot1_bps: 8000 });
  });

  test("F01-E4 signed in already: the welcome page sends you home", async ({ browser, baseURL, watch }) => {
    const c = await couple();
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto("/");
    await p.waitForURL("**/home");
  });
});

test.describe("F02 partner joins", () => {
  test("F02-H1 partner opens the link, signs in, claims the placeholder, both see each other live", async ({ browser, baseURL, watch }) => {
    const c = await couple(["Priya", "Aarav"], { joined: false });
    const inv = must(await c.a.sb.rpc("create_invite", { p_couple: c.id }));
    const priya = await phoneFor(browser, c.a, baseURL!, watch);
    await priya.goto("/home");
    await expect(visible(priya, "Aarav hasn't joined yet", false)).toBeVisible();

    const ctx = await browser.newContext({ baseURL });
    const aarav = await ctx.newPage();
    watch(aarav);
    await aarav.goto(`/join?t=${inv.token}`);
    await expect(visible(aarav, "Priya invited you")).toBeVisible();
    expect(await axe(aarav)).toEqual([]);
    await aarav.getByRole("button", { name: "Sign in to join" }).click();
    await signInWithEmail(aarav, emailFor("aarav"));
    await aarav.waitForURL("**/join**");
    await expect(aarav.getByLabel("Your name")).toHaveValue("Aarav");
    await aarav.getByRole("button", { name: "Join Priya" }).click();
    await aarav.waitForURL("**/home");
    await expect(visible(priya, "Aarav hasn't joined yet", false)).toBeHidden({ timeout: 4000 });
  });

  test("F02-E1 a used or revoked link shows a clear message and the code box", async ({ page }) => {
    const c = await couple(["Priya", "Aarav"], { joined: false });
    const inv = must(await c.a.sb.rpc("create_invite", { p_couple: c.id }));
    must(await c.a.sb.rpc("create_invite", { p_couple: c.id })); // replaces the first
    await page.goto(`/join?t=${inv.token}`);
    await expect(visible(page, /isn't valid any more/)).toBeVisible();
    await expect(page.getByLabel("Invite code")).toBeVisible();
  });

  test("F02-E2 a person already in a couple can't join another", async ({ browser, baseURL, watch }) => {
    const other = await couple(["Ravi", "Sana"], { joined: false });
    const inv = must(await other.a.sb.rpc("create_invite", { p_couple: other.id }));
    const c = await couple();
    const p = await phoneFor(browser, c.b, baseURL!, watch);
    await p.goto(`/join?code=${inv.code}`);
    await p.getByLabel("Your name").fill("Aarav");
    await p.getByRole("button", { name: "Join", exact: true }).click();
    await expect(visible(p, /already in a couple/)).toBeVisible();
  });

  test("F02-E3 opening your own invite says so", async ({ browser, baseURL, watch }) => {
    const c = await couple(["Priya", "Aarav"], { joined: false });
    const inv = must(await c.a.sb.rpc("create_invite", { p_couple: c.id }));
    const p = await phoneFor(browser, c.a, baseURL!, watch);
    await p.goto(`/join?code=${inv.code}`);
    await p.getByLabel("Your name").fill("Me again");
    await p.getByRole("button", { name: "Join", exact: true }).click();
    await expect(visible(p, /already in a couple|your own invite/)).toBeVisible();
  });

  test("F02-N1 a wrong code is refused, and too many wrong codes are blocked", async ({ browser, baseURL, watch }) => {
    const solo = await person("solo");
    const p = await phoneFor(browser, solo, baseURL!, watch);
    for (let i = 0; i < 10; i++) must(await solo.sb.rpc("accept_invite", { p_code: "ZZZZZZ", p_profile: {} }));
    await p.goto("/join?code=ZZZZZ2");
    await p.getByLabel("Your name").fill("Solo");
    await p.getByRole("button", { name: "Join", exact: true }).click();
    await expect(visible(p, /Too many tries/)).toBeVisible();
  });

  test("F02-E4 the invite code survives a reload of the invite screen", async ({ browser, baseURL, watch }) => {
    const a = await person("inviter");
    must(await a.sb.rpc("create_couple", { p: { me: { display_name: "Lena" }, partner: { display_name: "Omar" }, split: { mode: "equal" }, client: randomUUID() } }));
    const p = await phoneFor(browser, a, baseURL!, watch);
    await p.goto("/setup/invite");
    const code = await p.getByLabel(/^Code:/).textContent();
    await p.reload();
    await expect(p.getByLabel(/^Code:/)).toHaveText(code!);
  });
});
