import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { validateCode } from "@/lib/claims/validate";
import { CODE_ALPHABET } from "@/lib/codes";
import { db } from "@/lib/db";
import { isPerkVisible } from "@/lib/perks/visibility";
import { credit, makeMember, makePerk, makeStore } from "../helpers";

describe("rule 1 · perk visibility", () => {
  it("needs perk LIVE, store LIVE, not ended, under its claim cap, and a store that can pay", async () => {
    const { store } = await makeStore({ price: 150, cap: 1000 });
    await credit(store.id, "TOPUP", 5000);
    const live = await makePerk(store.id);
    expect(await isPerkVisible(db, live.id)).toBe(true);

    expect(await isPerkVisible(db, (await makePerk(store.id, { status: "IN_REVIEW" })).id)).toBe(
      false,
    );
    expect(
      await isPerkVisible(
        db,
        (await makePerk(store.id, { endsAt: new Date(Date.now() - 1000) })).id,
      ),
    ).toBe(false);

    const capped = await makePerk(store.id, { monthlyClaimCap: 1 });
    await claimPerk((await makeMember()).id, capped.id, false);
    expect(await isPerkVisible(db, capped.id)).toBe(false);

    const { store: broke } = await makeStore({ price: 150 });
    await credit(broke.id, "TOPUP", 100);
    expect(await isPerkVisible(db, (await makePerk(broke.id)).id)).toBe(false);

    const { store: paused } = await makeStore({ status: "PAUSED" });
    await credit(paused.id, "TOPUP", 5000);
    expect(await isPerkVisible(db, (await makePerk(paused.id)).id)).toBe(false);
  });
});

describe("rule 2 · claiming", () => {
  it("issues a LOOP code, sends it on WhatsApp and activates the member", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id, { codeValidDays: 14 });
    const m = await makeMember();
    const now = new Date();
    const res = await claimPerk(m.id, perk.id, false, now);
    expect(res.created).toBe(true);
    expect(res.claim.code).toMatch(new RegExp(`^LOOP-[${CODE_ALPHABET}]{4}$`));
    expect(res.claim.expiresAt.getTime() - now.getTime()).toBe(14 * 86_400_000);
    expect((await db.member.findUniqueOrThrow({ where: { id: m.id } })).activatedAt).toEqual(now);
    const msg = await db.message.findFirstOrThrow({ where: { template: "claim_code" } });
    expect(msg.toPhone).toBe(m.user.phone);
    expect(msg.status).toBe("SENT");
  });

  it("a second claim on the same perk returns the same code", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const m = await makeMember();
    const a = await claimPerk(m.id, perk.id, true);
    const b = await claimPerk(m.id, perk.id, true);
    expect(b.created).toBe(false);
    expect(b.claim.code).toBe(a.claim.code);
    expect(await db.claim.count()).toBe(1);
    expect(await db.lead.count()).toBe(1);
  });

  it("opting in writes a store consent with the exact wording", async () => {
    const { store } = await makeStore({ name: "Lina's Closet" });
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const m = await makeMember();
    await claimPerk(m.id, perk.id, true);
    const consent = await db.consent.findFirstOrThrow({
      where: { memberId: m.id, scope: "STORE_CONTACT" },
    });
    expect(consent).toMatchObject({
      storeId: store.id,
      wording: "Let Lina's Closet contact me",
      wordingVer: "store-contact-v1",
    });
  });

  it("refuses blocked members and perks that aren't visible", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const m = await makeMember();
    await db.user.update({ where: { id: m.userId }, data: { blockedAt: new Date() } });
    await expect(claimPerk(m.id, perk.id, false)).rejects.toMatchObject({ code: "NOT_A_MEMBER" });
    const draft = await makePerk(store.id, { status: "DRAFT" });
    await expect(claimPerk((await makeMember()).id, draft.id, false)).rejects.toMatchObject({
      code: "PERK_NOT_AVAILABLE",
    });
  });
});

describe("rule 5 · validating a code", () => {
  async function setup() {
    const { store, owner } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const m = await makeMember({ name: "Maya Khoury" });
    const { claim } = await claimPerk(m.id, perk.id, true);
    return { store, owner, claim };
  }

  it("marks the code used with the order total and who validated", async () => {
    const { store, owner, claim } = await setup();
    const typed = claim.code.replace("LOOP-", "loop ").toLowerCase();
    const res = await validateCode({
      storeId: store.id,
      userId: owner.id,
      code: typed,
      orderTotalCents: 9500,
    });
    expect(res).toMatchObject({ code: claim.code, perk: "15% off", member: "Maya K." });
    const after = await db.claim.findUniqueOrThrow({ where: { id: claim.id } });
    expect(after).toMatchObject({ status: "USED", orderTotalCents: 9500, validatedById: owner.id });
    expect(after.usedAt).not.toBeNull();
  });

  it("refuses used, expired, unknown and other stores' codes, and logs each", async () => {
    const { store, owner, claim } = await setup();
    await validateCode({
      storeId: store.id,
      userId: owner.id,
      code: claim.code,
      orderTotalCents: null,
    });
    await expect(
      validateCode({
        storeId: store.id,
        userId: owner.id,
        code: claim.code,
        orderTotalCents: null,
      }),
    ).rejects.toMatchObject({
      code: "CODE_ALREADY_USED",
    });
    await expect(
      validateCode({
        storeId: store.id,
        userId: owner.id,
        code: "LOOP-ZZZZ",
        orderTotalCents: null,
      }),
    ).rejects.toMatchObject({
      code: "CODE_NOT_FOUND",
    });
    const other = await setup();
    await expect(
      validateCode({
        storeId: store.id,
        userId: owner.id,
        code: other.claim.code,
        orderTotalCents: null,
      }),
    ).rejects.toMatchObject({
      code: "CODE_OTHER_STORE",
    });
    await db.claim.update({
      where: { id: other.claim.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expect(
      validateCode({
        storeId: other.store.id,
        userId: other.owner.id,
        code: other.claim.code,
        orderTotalCents: null,
      }),
    ).rejects.toMatchObject({ code: "CODE_EXPIRED_CLAIM" });
    expect(await db.auditLog.count({ where: { action: "code.validate_failed" } })).toBe(4);
  });
});
