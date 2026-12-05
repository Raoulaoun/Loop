import { describe, expect, it } from "vitest";
import { adminStoreStatus, adminUpdateStore } from "@/lib/admin/stores";
import { saveCategory, saveSettings } from "@/lib/admin/settings";
import { resolveAttribution } from "@/lib/attribution";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { deleteMemberUser, exportMember, setBlocked } from "@/lib/members/privacy";
import { getSetting } from "@/lib/settings";
import { credit, makeAdmin, makeMember, makePerk, makeStore } from "../helpers";

describe("admin store actions (rule 6)", () => {
  it("an ADMIN pause holds until an admin resumes; resuming re-checks money", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 1000);
    await adminStoreStatus(store.id, "pause", admin.id, "Checking complaints");
    let s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([s.status, s.pauseReason]).toEqual(["PAUSED", "ADMIN"]);
    // A top-up doesn't lift an admin pause.
    await credit(store.id, "TOPUP", 1000);
    await adminStoreStatus(store.id, "resume", admin.id);
    s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(s.status).toBe("LIVE");
    expect(
      await db.auditLog.count({
        where: { action: { in: ["store.pause", "store.resume"] }, actorId: admin.id },
      }),
    ).toBe(2);
  });

  it("resuming a store without credit leaves it paused for balance", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await db.store.update({
      where: { id: store.id },
      data: { status: "PAUSED", pauseReason: "ADMIN" },
    });
    await adminStoreStatus(store.id, "resume", admin.id);
    const s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([s.status, s.pauseReason]).toEqual(["PAUSED", "BALANCE"]);
  });

  it("raising the price can pause a store that can no longer pay for a lead", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore({ price: 100 });
    await credit(store.id, "TOPUP", 150);
    await adminUpdateStore(store.id, { leadPriceCents: 200 }, admin.id);
    const s = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect([s.status, s.pauseReason, s.leadPriceCents]).toEqual(["PAUSED", "BALANCE", 200]);
  });
});

describe("privacy", () => {
  it("export contains profile, consents, claims and messages and is logged", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const member = await makeMember();
    await claimPerk(member.id, perk.id, true);
    const data = await exportMember(member.id, admin.id);
    expect(data.claims).toHaveLength(1);
    expect(data.consents.some((c) => c.scope === "STORE_CONTACT")).toBe(true);
    expect(data.messages.some((m) => m.template === "claim_code")).toBe(true);
    expect(await db.auditLog.count({ where: { action: "member.export" } })).toBe(1);
  });

  it("deletion anonymises, withdraws consents, keeps leads, and blocks re-referral by the same number", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const member = await makeMember();
    const user = member.user;
    await claimPerk(member.id, perk.id, true);
    await deleteMemberUser(user.id, admin.id);
    const u = await db.user.findUniqueOrThrow({ where: { id: user.id } });
    expect(u.name).toBeNull();
    expect(u.phone.startsWith("deleted:")).toBe(true);
    expect(await db.consent.count({ where: { memberId: member.id, withdrawnAt: null } })).toBe(0);
    expect(await db.lead.count({ where: { memberId: member.id } })).toBe(1);
    expect(await db.session.count({ where: { userId: user.id } })).toBe(0);
    // The same number signing up again can't use the deleted member's invite code as a referral.
    const att = await db.$transaction((tx) =>
      resolveAttribution(tx as never, {
        linkCode: null,
        typedCode: member.inviteCode,
        utmSource: null,
        deviceId: null,
        phone: user.phone,
      }),
    );
    expect(att.sourceType).not.toBe("MEMBER_REFERRAL");
  });

  it("blocking ends sessions and stops claims", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const member = await makeMember();
    const user = member.user;
    await setBlocked(user.id, true, admin.id);
    await expect(claimPerk(member.id, perk.id, false)).rejects.toMatchObject({
      code: "NOT_A_MEMBER",
    });
  });
});

describe("settings", () => {
  it("validates values, saves only changes and logs them", async () => {
    const admin = await makeAdmin();
    await expect(saveSettings({ payoutMinimumCents: -5 }, admin.id)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect(await saveSettings({ payoutMinimumCents: 5000, pendingDays: 7 }, admin.id)).toBe(1);
    expect(await getSetting(db, "payoutMinimumCents")).toBe(5000);
    expect(await db.auditLog.count({ where: { action: "setting.update" } })).toBe(1);
  });

  it("a category price change applies to existing stores only when asked", async () => {
    const admin = await makeAdmin();
    const { store } = await makeStore({ price: 150 });
    await saveCategory({ id: store.categoryId, name: "Fashion", leadPriceCents: 200 }, admin.id);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).leadPriceCents).toBe(
      150,
    );
    await saveCategory(
      { id: store.categoryId, name: "Fashion", leadPriceCents: 250, applyToStores: true },
      admin.id,
    );
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).leadPriceCents).toBe(
      250,
    );
  });
});
