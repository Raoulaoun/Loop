import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import {
  archiveCampaign,
  createApiKey,
  createCampaign,
  isBot,
  linkDaily,
  linkStats,
  periodOf,
  recordClick,
  revokeApiKey,
  verifyApiKey,
} from "@/lib/links";
import { joinLoop } from "@/lib/members/join";
import { credit, makeAdmin, makeMember, makePartner, makePerk, makeStore, phone } from "../helpers";

const PHONE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const admin = { adminId: null, label: "test" };
const click = (
  kind: "CAMPAIGN" | "PARTNER" | "SHOP" | "MEMBER",
  ref: string,
  visitorId: string,
  at?: Date,
) => recordClick({ kind, ref, visitorId, userAgent: PHONE_UA }, at);
const newUser = () => db.user.create({ data: { phone: phone(), verifiedAt: new Date() } });

describe("link clicks", () => {
  it("leaves out link previews and scripts", () => {
    expect(isBot("WhatsApp/2.23.20.0 A")).toBe(true);
    expect(isBot("facebookexternalhit/1.1")).toBe(true);
    expect(isBot("curl/8.4.0")).toBe(true);
    expect(isBot(null)).toBe(true);
    expect(isBot(PHONE_UA)).toBe(false);
  });

  it("counts a device once per 30 minutes per link, and never a bot", async () => {
    const t = new Date("2026-12-09T10:00:00Z");
    expect(await click("PARTNER", "BEIRUT", "dev-1", t)).toBe(true);
    expect(await click("PARTNER", "BEIRUT", "dev-1", new Date(t.getTime() + 10 * 60_000))).toBe(
      false,
    );
    expect(await click("SHOP", "store-x", "dev-1", new Date(t.getTime() + 10 * 60_000))).toBe(true);
    expect(await click("PARTNER", "BEIRUT", "dev-1", new Date(t.getTime() + 31 * 60_000))).toBe(
      true,
    );
    expect(
      await recordClick({
        kind: "PARTNER",
        ref: "BEIRUT",
        visitorId: "dev-2",
        userAgent: "WhatsApp/2",
      }),
    ).toBe(false);
    expect(
      await recordClick({ kind: "PARTNER", ref: "BEIRUT", visitorId: null, userAgent: PHONE_UA }),
    ).toBe(false);
    expect(await db.linkClick.count({ where: { ref: "BEIRUT" } })).toBe(2);
  });
});

describe("campaign links", () => {
  it("makes the slug from the name, keeps slugs unique and audits", async () => {
    const a = await makeAdmin();
    const c = await createCampaign(
      { name: "Insta Story — Dec 9!", channel: "Instagram", target: "/perks" },
      { adminId: a.id, label: `admin:${a.id}` },
    );
    expect(c).toMatchObject({ slug: "insta-story-dec-9", channel: "instagram", target: "/perks" });
    await expect(createCampaign({ name: "Insta story dec 9" }, admin)).rejects.toMatchObject({
      code: "SLUG_TAKEN",
    });
    const log = await db.auditLog.findFirstOrThrow({ where: { action: "campaign.created" } });
    expect(log).toMatchObject({ actorId: a.id, target: `campaign:${c.id}` });
  });

  it("opens only Loop pages or a live store page", async () => {
    const { store } = await makeStore();
    await expect(
      createCampaign({ name: "x1", target: "https://evil.example" }, admin),
    ).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(createCampaign({ name: "x2", target: "/admin" }, admin)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    await expect(createCampaign({ name: "x3", target: "/s/nobody" }, admin)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect((await createCampaign({ name: "x4", target: `/s/${store.slug}` }, admin)).target).toBe(
      `/s/${store.slug}`,
    );
  });

  it("records the campaign on the member and reports clicks, sign-ups, leads and revenue", async () => {
    const c = await createCampaign({ name: "flyer", channel: "flyer" }, admin);
    const quiet = await createCampaign({ name: "quiet" }, admin);
    await click("CAMPAIGN", c.slug, "dev-a");
    await click("CAMPAIGN", c.slug, "dev-b");
    await click("CAMPAIGN", c.slug, "dev-b", new Date(Date.now() + 40 * 60_000));

    const { store } = await makeStore({ price: 200 });
    await credit(store.id, "TOPUP", 5_000);
    const perk = await makePerk(store.id);
    const m = await joinLoop({
      userId: (await newUser()).id,
      name: "Rana",
      alerts: false,
      consent: true,
      campaignSlug: c.slug,
      utmSource: "loop",
      deviceId: "dev-a",
    });
    expect(m).toMatchObject({ campaignId: c.id, sourceType: "CONTENT" });
    await claimPerk(m.id, perk.id, true);

    const rows = await linkStats(periodOf(30, new Date(Date.now() + 3_600_000)), {
      kind: "CAMPAIGN",
    });
    const row = rows.find((r) => r.ref === c.slug)!;
    expect(row).toMatchObject({
      owner: "flyer",
      clicks: 3,
      visitors: 2,
      signups: 1,
      active: 1,
      paidLeads: 1,
      revenueCents: 200,
      converted: 1,
      conversion: 0.5,
    });
    // A campaign shows before its first click.
    expect(rows.find((r) => r.ref === quiet.slug)).toMatchObject({ clicks: 0, signups: 0 });
    const daily = await linkDaily(
      "CAMPAIGN",
      c.slug,
      periodOf(30, new Date(Date.now() + 3_600_000)),
    );
    expect(daily.reduce((a, d) => a + d.signups, 0)).toBe(1);
  });

  it("stopping a link keeps its numbers and audits", async () => {
    const c = await createCampaign({ name: "old" }, admin);
    await click("CAMPAIGN", c.slug, "dev-z");
    await archiveCampaign(c.slug, admin);
    const [row] = await linkStats(periodOf(0), { kind: "CAMPAIGN", ref: c.slug });
    expect(row).toMatchObject({ clicks: 1, archived: true });
    expect(await db.auditLog.count({ where: { action: "campaign.archived" } })).toBe(1);
  });
});

describe("partner, member and shop links", () => {
  it("credits sign-ups to the partner code, inviter and shop, and leaves demo accounts out", async () => {
    const partner = await makePartner({ code: "BEIRUTDEALS" });
    await click("PARTNER", "BEIRUTDEALS", "dev-1");
    await makeMember({ partnerId: partner.id }).then((m) =>
      db.member.update({ where: { id: m.id }, data: { sourceCode: "BEIRUTDEALS" } }),
    );
    const inviter = await makeMember({ name: "Maya", inviteCode: "MAYA24" });
    await click("MEMBER", "MAYA24", "dev-2");
    const friend = await joinLoop({
      userId: (await newUser()).id,
      name: "Lea",
      alerts: false,
      consent: true,
      linkCode: "MAYA24",
    });
    expect(friend.referrerId).toBe(inviter.id);
    const { store } = await makeStore({ name: "Lina's Closet" });
    await joinLoop({
      userId: (await newUser()).id,
      name: "Sam",
      alerts: false,
      consent: true,
      shopSlug: store.slug,
    });
    const demoUser = await db.user.create({
      data: { phone: phone(), verifiedAt: new Date(), demo: true },
    });
    await joinLoop({
      userId: demoUser.id,
      name: "Demo",
      alerts: false,
      consent: true,
      linkCode: "MAYA24",
    });

    const rows = await linkStats(periodOf(30, new Date(Date.now() + 60_000)));
    const get = (kind: string, ref: string) => rows.find((r) => r.kind === kind && r.ref === ref);
    // Joined with the code but not after clicking on that device: no conversion.
    expect(get("PARTNER", "BEIRUTDEALS")).toMatchObject({ converted: 0, conversion: 0 });
    expect(get("PARTNER", "BEIRUTDEALS")).toMatchObject({
      owner: partner.displayName,
      clicks: 1,
      signups: 1,
    });
    expect(get("MEMBER", "MAYA24")).toMatchObject({ owner: "Maya", clicks: 1, signups: 1 });
    expect(get("SHOP", store.slug)).toMatchObject({ owner: "Lina's Closet", signups: 1 });
  });
});

describe("API keys", () => {
  it("work until revoked; only the hash is kept", async () => {
    const a = await makeAdmin();
    const k = await createApiKey("Grok", a.id);
    expect(k.key).toMatch(/^loop_/);
    const stored = await db.apiKey.findUniqueOrThrow({ where: { id: k.id } });
    expect(stored.hash).not.toContain(k.key);
    expect((await verifyApiKey(`Bearer ${k.key}`))?.name).toBe("Grok");
    expect(await verifyApiKey(`Bearer ${k.key}x`)).toBeNull();
    expect(await verifyApiKey(null)).toBeNull();
    await revokeApiKey(k.id, a.id);
    expect(await verifyApiKey(`Bearer ${k.key}`)).toBeNull();
    expect(
      (await db.auditLog.findMany({ where: { target: `apikey:${k.id}` } }))
        .map((l) => l.action)
        .sort(),
    ).toEqual(["apikey.created", "apikey.revoked"]);
  });
});

describe("link redirects", () => {
  it("are relative, so they keep the visitor's domain behind Railway's proxy", async () => {
    const { redirectTo } = await import("@/lib/redirect");
    expect(redirectTo("/?ref=BEIRUTDEALS").headers.get("location")).toBe("/?ref=BEIRUTDEALS");
    expect(redirectTo("//evil.example").headers.get("location")).toBe("/");
    expect(redirectTo("https://evil.example").headers.get("location")).toBe("/");
  });
});
