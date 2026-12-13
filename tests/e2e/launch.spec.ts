import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { formatMonthKey } from "@/lib/time";

// Milestone 10 "done when": store signs up, gets approved, tops up; member joins
// through a partner link, claims, opts in; store validates; partner sees the earning.
// Runs against the seeded test database with the dev WhatsApp provider, which shows
// sign-in codes on screen. Seed numbers: admin and the BEIRUTDEALS partner.

const ADMIN = "+99996170000001";
const PARTNER = "+99996170200001";
const stamp = String(Date.now()).slice(-7);
const STORE = `E2E Shop ${stamp}`;
const STORE_PHONE = `+9995${stamp}`;
const MEMBER_PHONE = `+9996${stamp}`;

async function enterCode(page: Page, opts: { sendsItself?: boolean } = {}) {
  const code = (await page.locator("strong.tracking-widest").textContent())!.trim();
  await page.fill("#code", code);
  // The member code screen sends itself once all six digits are in.
  if (opts.sendsItself) return;
  await page
    .locator("form", { has: page.locator("#code") })
    .locator("button[type=submit]")
    .click();
}

async function signIn(browser: Browser, phone: string) {
  const page = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await page.goto("/signin");
  await page.fill("#phone", phone);
  await page.click('button:has-text("Send my code")');
  await page.waitForURL("**/signin/verify");
  await enterCode(page);
  await page.waitForLoadState("networkidle");
  return page;
}

test("launch run-through", async ({ browser }) => {
  const errors: string[] = [];
  const watch = (page: Page) =>
    page.on("response", (r) => {
      if (r.status() >= 500) errors.push(`${r.status()} ${r.url()}`);
    });

  // 1 · A store signs up and completes setup.
  const store = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  watch(store);
  await store.goto(`/store/signup?storeName=${encodeURIComponent(STORE)}`);
  await store.fill("#phone", STORE_PHONE);
  const fashion = await store
    .locator("#categoryId option", { hasText: "Fashion and Beauty" })
    .getAttribute("value");
  await store.selectOption("#categoryId", fashion!);
  await store.click('button:has-text("Create my store")');
  await store.waitForURL("**/store/signup/verify");
  await enterCode(store);
  await store.waitForURL("**/store/setup");
  await expect(store.getByText("Your store page is not live yet")).toBeVisible();
  await store.locator("#how").getByText("Online store").click();
  await store.locator("#how").getByRole("button", { name: "Save" }).click();
  await expect(store.locator("#how").getByText("Saved.")).toBeVisible();

  await store.goto("/store/page");
  await store.fill("#about", "Handmade bags from Beirut.");
  await store.fill("#area", "Gemmayze");
  await store.click('button:has-text("Save")');
  await expect(store.getByText("Saved.")).toBeVisible();
  const logo = await sharp({
    create: { width: 400, height: 400, channels: 3, background: "#0F6B5C" },
  })
    .png()
    .toBuffer();
  const logoForm = store.locator("form", { has: store.locator("input[name=kind][value=LOGO]") });
  await logoForm
    .locator("input[type=file]")
    .setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: logo });
  await logoForm.locator('button:has-text("Upload")').click();
  await expect(store.getByText("Uploaded.")).toBeVisible();

  await store.goto("/store/perks?new=1");
  await store.fill("#value", "15");
  await store.click('button:has-text("Save perk")');
  await store.waitForURL("**/store/perks?saved=**");

  await store.goto("/store/setup");
  await store.click("label:has(input[value=EMAIL])");
  await store.fill("#invoiceEmail", "rana@example.com");
  await store.click('button:has-text("Save details")');
  await expect(store.getByText("Saved.")).toBeVisible();
  await store.reload();
  await store.click('button:has-text("Send for review")');
  await expect(store.getByText("We're checking your page")).toBeVisible();

  // 2 · Admin approves it (no founding credit: the store pays its own way).
  const admin = await signIn(browser, ADMIN);
  watch(admin);
  await admin.goto("/admin/review");
  const card = admin.locator("div.rounded-2xl", { hasText: `New store · ${STORE}` }).last();
  const founding = card.locator("input[name=founding]");
  if (await founding.count()) await founding.uncheck();
  await card.locator("button[value=approve]").click();
  await expect(admin.getByText("Approved.")).toBeVisible();

  // 3 · The store tops up and admin confirms the payment.
  await store.goto("/store/balance");
  const reference = (await store.locator("input[name=reference]").inputValue()).trim();
  await store.locator("input[name=method]").first().check();
  await store.click('button:has-text("I\'ve sent the payment")');
  await expect(store.getByText(`We'll confirm payment ${reference}`)).toBeVisible();
  await admin.goto("/admin/payments");
  await admin.locator("tr", { hasText: reference }).locator("button[value=confirm]").click();
  await expect(admin.getByText("Confirmed. Credit added.")).toBeVisible();

  await store.goto("/perks");
  await expect(store.getByText(STORE).first()).toBeVisible();
  const storeHref = await store
    .locator("a[href^='/s/']", { hasText: STORE })
    .first()
    .getAttribute("href");
  expect(storeHref).toBeTruthy();

  // 4 · A member joins through the partner's link, claims and opts in.
  const member = await (
    await browser.newContext({ viewport: { width: 420, height: 900 } })
  ).newPage();
  watch(member);
  await member.goto("/r/BEIRUTDEALS");
  await member.goto(storeHref!);
  await member.click('button:has-text("Join free to claim")');
  await member.waitForURL("**/join?next=**");
  await member.fill("#name", "Lea Run");
  await member.fill("#phone", MEMBER_PHONE);
  await member.click('button:has-text("Get in and explore perks")');
  await member.waitForURL("**/join/verify");
  await enterCode(member, { sendsItself: true });
  await member.waitForURL(`**${storeHref}`);
  await member.locator("input[name=optIn]").first().check();
  await member.locator('button:has-text("Claim")').first().click();
  await member.waitForURL("**/me/claimed/**");
  const code = (await member.locator("[data-code]").first().textContent())!.trim();
  expect(code).toMatch(/^LOOP-/);

  // 5 · The store sees the lead and validates the code.
  await store.goto("/store/leads");
  await expect(store.locator("td", { hasText: "Lea R." })).toBeVisible();
  await store.goto("/store/validate");
  await store.fill("#code", code);
  await store.fill("#total", "60");
  await store.click('button:has-text("Validate")');
  await expect(store.getByText(`${code} is valid`)).toBeVisible();

  // 6 · A week later the charge is final; at month end the partner earns from it.
  const out = execFileSync(
    "npx",
    ["tsx", "--tsconfig", "tsconfig.json", "tests/e2e/advance-time.ts"],
    {
      encoding: "utf8",
    },
  );
  const { earnings } = JSON.parse(out.trim().split("\n").pop()!);
  const partner = await signIn(browser, PARTNER);
  watch(partner);
  await partner.goto("/partner");
  const row = partner.locator(`li[data-month="${earnings.month}"]`);
  await expect(row).toContainText(formatMonthKey(earnings.month));
  await expect(row.locator("[data-share]")).not.toHaveText("$0.00");

  expect(errors).toEqual([]);
});
