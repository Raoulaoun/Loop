import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { flagLead } from "@/lib/disputes";
import { runJob } from "@/lib/jobs";
import { getStoreMoney } from "@/lib/ledger";
import { refundLead } from "@/lib/ledger/charge";
import { addFoundingCredit } from "@/lib/ledger/credit";
import { isPerkVisible } from "@/lib/perks/visibility";
import { decideReview } from "@/lib/review";
import { addPhoto, createPerk, updateProfile } from "@/lib/stores/content";
import { submitStore, updateBusiness } from "@/lib/stores/setup";
import { transaction } from "@/lib/tx";
import { credit, makeAdmin, makeMember, makePerk, makeStore } from "../helpers";

// Christmas window Dec 7–28, 2026 (Beirut, UTC+2 in December).
const BEFORE = new Date("2026-12-06T21:59:00Z"); // Dec 6, 23:59 Beirut
const FIRST = new Date("2026-12-06T22:00:00Z"); //  Dec 7, 00:00 Beirut
const DURING = new Date("2026-12-15T10:00:00Z");
const LAST = new Date("2026-12-28T21:59:00Z"); //   Dec 28, 23:59 Beirut
const AFTER = new Date("2026-12-28T22:00:00Z"); //  Dec 29, 00:00 Beirut
const LATER = new Date("2027-01-05T10:00:00Z");

async function useWindow() {
  await db.setting.update({
    where: { key: "christmasWindow" },
    data: { value: { firstDay: "2026-12-07", lastDay: "2026-12-28" } },
  });
}

async function leadAt(storeId: string, at: Date) {
  const perk = await makePerk(storeId);
  const m = await makeMember();
  const r = await claimPerk(m.id, perk.id, true, at);
  return { ...r, perk, member: m };
}

const chargeOf = (leadId: string) =>
  db.ledgerEntry.findUniqueOrThrow({ where: { leadId_type: { leadId, type: "LEAD_CHARGE" } } });

describe("Christmas offer: free leads", () => {
  it("a lead inside the window costs $0.00, is logged, and touches no credit", async () => {
    await useWindow();
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 1_000);
    await credit(store.id, "BONUS", 500);
    const { charge } = await leadAt(store.id, DURING);
    expect(charge).toMatchObject({ charged: true, cashCents: 0, bonusCents: 0 });
    if (!charge?.charged) throw new Error("expected a lead");
    const lead = await db.lead.findUniqueOrThrow({ where: { id: charge.leadId } });
    expect(lead.priceCents).toBe(0);
    const line = await chargeOf(lead.id);
    expect(line).toMatchObject({
      amountCents: 0,
      cashCents: 0,
      bonusCents: 0,
      status: "FINAL",
      note: "Free during Christmas",
    });
    const money = await getStoreMoney(db, store.id, DURING);
    expect(money).toMatchObject({ available: 1_500, cash: 1_000, pendingCharges: 0 });
  });

  it("a lead after the window costs the category price, as before", async () => {
    await useWindow();
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 1_000);
    const { charge } = await leadAt(store.id, AFTER);
    if (!charge?.charged) throw new Error("expected a lead");
    expect(charge.cashCents).toBe(150);
    expect(await chargeOf(charge.leadId)).toMatchObject({
      amountCents: -150,
      status: "PENDING",
      note: null,
    });
  });

  it("the edges follow Beirut days: Dec 6 23:59 paid, Dec 7 00:00 and Dec 28 23:59 free", async () => {
    await useWindow();
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 5_000);
    const price = async (at: Date) => {
      const { charge } = await leadAt(store.id, at);
      if (!charge?.charged) throw new Error("expected a lead");
      return 0 - (await chargeOf(charge.leadId)).amountCents || 0;
    };
    expect(await price(BEFORE)).toBe(150);
    expect(await price(FIRST)).toBe(0);
    expect(await price(LAST)).toBe(0);
    expect(await price(AFTER)).toBe(150);
  });

  it("a store with $0 still shows its perk and gets free leads in the window; budget doesn't block either", async () => {
    await useWindow();
    const { store } = await makeStore({ price: 150, cap: 100 });
    const perk = await makePerk(store.id);
    expect(await isPerkVisible(db, perk.id, BEFORE)).toBe(false);
    expect(await isPerkVisible(db, perk.id, DURING)).toBe(true);
    const m = await makeMember();
    const { charge } = await claimPerk(m.id, perk.id, true, DURING);
    expect(charge).toMatchObject({ charged: true });
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("LIVE");
    expect(await isPerkVisible(db, perk.id, AFTER)).toBe(false);
  });

  it("the hourly job resumes stores paused for credit when the window opens and pauses them after", async () => {
    await useWindow();
    const { store } = await makeStore({ price: 150 });
    await db.store.update({
      where: { id: store.id },
      data: { status: "PAUSED", pauseReason: "BALANCE" },
    });
    await runJob("christmas", FIRST);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("LIVE");
    await runJob("christmas", DURING); // safe to run again
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("LIVE");
    await runJob("christmas", AFTER);
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({
      status: "PAUSED",
      pauseReason: "BALANCE",
    });
  });

  it("a free lead has nothing to refund or flag", async () => {
    await useWindow();
    const { store, owner } = await makeStore();
    const { charge } = await leadAt(store.id, DURING);
    if (!charge?.charged) throw new Error("expected a lead");
    expect(await transaction((tx) => refundLead(tx, charge.leadId, null, DURING))).toEqual([]);
    expect(await db.ledgerEntry.count({ where: { type: "REFUND" } })).toBe(0);
    await expect(
      flagLead(
        { storeId: store.id, leadId: charge.leadId, reason: "WRONG_NUMBER", userId: owner.id },
        DURING,
      ),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});

describe("Christmas offer: founding credit", () => {
  async function approvedStore(at: Date) {
    const admin = await makeAdmin();
    const { store, owner } = await makeStore({ status: "SETTING_UP", price: 150 });
    await db.store.update({ where: { id: store.id }, data: { liveAt: null } });
    await updateProfile(store.id, { about: "Gifts", area: "Hamra" });
    await addPhoto(store.id, "LOGO", "/x/logo.webp");
    await createPerk(store.id, { type: "PERCENT_OFF", value: "15", validWhere: "BOTH" });
    await updateBusiness(store.id, { receiptsBy: "WHATSAPP" });
    await submitStore(store.id, owner.id);
    const item = await db.reviewItem.findFirstOrThrow({
      where: { kind: "STORE", refId: store.id },
    });
    await decideReview(item.id, "approve", admin.id, { foundingCredit: true }, at);
    return { store, admin };
  }
  const founding = (storeId: string) =>
    db.ledgerEntry.count({ where: { storeId, type: "FOUNDING" } });

  it("a non-cohort store gets its 20 free leads only after Dec 28", async () => {
    await useWindow();
    const { store } = await approvedStore(DURING);
    expect(await founding(store.id)).toBe(0);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).foundingPending).toBe(
      true,
    );
    await runJob("christmas", LAST);
    expect(await founding(store.id)).toBe(0);
    await runJob("christmas", AFTER);
    expect(await founding(store.id)).toBe(1);
    expect((await getStoreMoney(db, store.id, AFTER)).available).toBe(20 * 150);
    await runJob("christmas", LATER); // granted once
    expect(await founding(store.id)).toBe(1);
  });

  it("a cohort store gets no founding credit, and none can be added by hand", async () => {
    await useWindow();
    const { store, admin } = await approvedStore(BEFORE);
    const perk = await db.perk.findFirstOrThrow({ where: { storeId: store.id } });
    await runJob("christmas", FIRST); // paused for credit before; live once leads are free
    const m = await makeMember();
    await claimPerk(m.id, perk.id, true, DURING);
    await runJob("christmas", AFTER);
    expect(await founding(store.id)).toBe(0);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).foundingPending).toBe(
      false,
    );
    await expect(
      transaction((tx) => addFoundingCredit(tx, store.id, 3_000, admin.id, undefined, LATER)),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("no founding credit can be added inside the window", async () => {
    await useWindow();
    const { store } = await makeStore();
    const admin = await makeAdmin();
    await expect(
      transaction((tx) => addFoundingCredit(tx, store.id, 3_000, admin.id, undefined, DURING)),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });

  it("after the window, approval with founding credit works as before", async () => {
    await useWindow();
    const { store } = await approvedStore(LATER);
    expect(await founding(store.id)).toBe(1);
  });
});
