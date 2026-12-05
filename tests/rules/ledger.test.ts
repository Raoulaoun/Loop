import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import {
  addAdjustment,
  confirmTopup,
  expireCredit,
  finaliseCharges,
  getStoreMoney,
  refreshStoreState,
  refundLead,
  requestTopup,
} from "@/lib/ledger";
import { transaction } from "@/lib/tx";
import { credit, ledgerOf, makeAdmin, makeMember, makePerk, makeStore } from "../helpers";

describe("rule 3 · charging a lead", () => {
  it("charges once, spending cash before bonus credit", async () => {
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "FOUNDING", 3000);
    await credit(store.id, "TOPUP", 100);
    const perk = await makePerk(store.id);
    const m = await makeMember();

    const res = await claimPerk(m.id, perk.id, true);
    expect(res.charge).toMatchObject({ charged: true, cashCents: 100, bonusCents: 50 });
    const charge = (await ledgerOf(store.id)).find((e) => e.type === "LEAD_CHARGE")!;
    expect(charge).toMatchObject({
      amountCents: -150,
      cashCents: -100,
      bonusCents: -50,
      status: "PENDING",
    });
    const money = await getStoreMoney(db, store.id);
    expect(money).toMatchObject({ available: 2950, cash: 0, bonus: 2950, pendingCharges: 150 });
  });

  it("never charges a store twice for the same member", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const [p1, p2] = [await makePerk(store.id), await makePerk(store.id)];
    const m = await makeMember();
    await claimPerk(m.id, p1.id, true);
    const second = await claimPerk(m.id, p2.id, true);
    expect(second.charge).toMatchObject({ charged: false, reason: "ALREADY_LEAD" });
    expect(await db.lead.count({ where: { storeId: store.id } })).toBe(1);
    expect((await ledgerOf(store.id)).filter((e) => e.type === "LEAD_CHARGE")).toHaveLength(1);
  });

  it("a claim without opt-in is free", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const res = await claimPerk((await makeMember()).id, perk.id, false);
    expect(res.charge).toBeNull();
    expect(await db.lead.count()).toBe(0);
  });

  it("pauses the store when credit runs out, and hides its perks", async () => {
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 300); // two leads
    const perk = await makePerk(store.id);
    await claimPerk((await makeMember()).id, perk.id, true);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("LIVE");
    await claimPerk((await makeMember()).id, perk.id, true);
    const after = await db.store.findUniqueOrThrow({ where: { id: store.id } });
    expect(after).toMatchObject({ status: "PAUSED", pauseReason: "BALANCE" });
    await expect(claimPerk((await makeMember()).id, perk.id, true)).rejects.toMatchObject({
      code: "PERK_NOT_AVAILABLE",
    });
    const paused = await db.message.findMany({ where: { template: "store_paused" } });
    expect(paused).toHaveLength(1);
    expect(await db.auditLog.count({ where: { action: "store.pause" } })).toBe(1);
  });

  it("pauses at the monthly cap and resumes when the cap is raised", async () => {
    const { store } = await makeStore({ price: 150, cap: 300 });
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    await claimPerk((await makeMember()).id, perk.id, true);
    await claimPerk((await makeMember()).id, perk.id, true);
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({
      status: "PAUSED",
      pauseReason: "BUDGET",
    });

    await db.store.update({ where: { id: store.id }, data: { monthlyCapCents: 1000 } });
    await transaction((tx) => refreshStoreState(tx, store.id));
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({
      status: "LIVE",
      pauseReason: null,
    });
  });

  it("does not lift an ADMIN pause automatically", async () => {
    const { store } = await makeStore();
    await db.store.update({
      where: { id: store.id },
      data: { status: "PAUSED", pauseReason: "ADMIN" },
    });
    await credit(store.id, "TOPUP", 5000);
    await transaction((tx) => refreshStoreState(tx, store.id));
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("PAUSED");
  });

  it("refunds with the same cash and bonus split as the charge, once", async () => {
    const { store } = await makeStore({ price: 150 });
    await credit(store.id, "TOPUP", 100);
    await credit(store.id, "BONUS", 1000);
    const perk = await makePerk(store.id);
    const res = await claimPerk((await makeMember()).id, perk.id, true);
    const leadId = res.charge!.charged ? res.charge!.leadId : "";
    await transaction((tx) => refundLead(tx, leadId, null));
    await transaction((tx) => refundLead(tx, leadId, null)); // second call does nothing
    const refunds = (await ledgerOf(store.id)).filter((e) => e.type === "REFUND");
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({
      amountCents: 150,
      cashCents: 100,
      bonusCents: 50,
      status: "FINAL",
    });
    expect(await getStoreMoney(db, store.id)).toMatchObject({ available: 1100, cash: 100 });
  });

  it("20 claims at once against credit for 5 leads charge exactly 5", async () => {
    const { store } = await makeStore({ price: 100 });
    await credit(store.id, "TOPUP", 500);
    const perk = await makePerk(store.id);
    const members = await Promise.all(Array.from({ length: 20 }, () => makeMember()));
    const results = await Promise.allSettled(members.map((m) => claimPerk(m.id, perk.id, true)));
    const charged = results.filter(
      (r) => r.status === "fulfilled" && r.value.charge?.charged,
    ).length;
    expect(charged).toBe(5);
    expect(await db.lead.count({ where: { storeId: store.id } })).toBe(5);
    expect((await getStoreMoney(db, store.id)).available).toBe(0);
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("PAUSED");
  });
});

describe("rule 4 · balances and monthly spend (Beirut time)", () => {
  it("counts a charge made just after Beirut midnight on the 1st in the new month", async () => {
    const { store } = await makeStore();
    // 2026-12-01 00:30 in Beirut (UTC+2) = 2026-11-30 22:30 UTC
    const justAfter = new Date("2026-11-30T22:30:00Z");
    const before = new Date("2026-11-30T21:30:00Z"); // 23:30 on Nov 30 in Beirut
    for (const [at, amt] of [
      [justAfter, 150],
      [before, 300],
    ] as const) {
      await db.ledgerEntry.create({
        data: {
          storeId: store.id,
          type: "LEAD_CHARGE",
          amountCents: -amt,
          cashCents: -amt,
          status: "FINAL",
          createdAt: at,
        },
      });
    }
    const money = await getStoreMoney(db, store.id, new Date("2026-12-10T10:00:00Z"));
    expect(money.monthSpend).toBe(150);
  });
});

describe("rule 8 · finalising charges", () => {
  it("finalises pending charges after 7 days, but not while a dispute is open", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const old = new Date(Date.now() - 8 * 86_400_000);
    const a = await claimPerk((await makeMember()).id, perk.id, true, old);
    const b = await claimPerk((await makeMember()).id, perk.id, true, old);
    await claimPerk((await makeMember()).id, perk.id, true); // recent
    const disputedLead = b.charge!.charged ? b.charge!.leadId : "";
    await db.dispute.create({ data: { leadId: disputedLead, reason: "NO_REPLY" } });

    const n = await transaction((tx) => finaliseCharges(tx));
    expect(n).toBe(1);
    expect(await transaction((tx) => finaliseCharges(tx))).toBe(0); // safe to run twice
    const charges = (await ledgerOf(store.id)).filter((e) => e.type === "LEAD_CHARGE");
    const byLead = Object.fromEntries(charges.map((c) => [c.leadId, c.status]));
    expect(byLead[a.charge!.charged ? a.charge!.leadId : ""]).toBe("FINAL");
    expect(byLead[disputedLead]).toBe("PENDING");
  });
});

describe("rule 9 · top-ups", () => {
  it("confirming writes TOPUP and BONUS lines, resumes a BALANCE pause, and can't run twice", async () => {
    const { store } = await makeStore();
    await db.store.update({
      where: { id: store.id },
      data: { status: "PAUSED", pauseReason: "BALANCE" },
    });
    const admin = await makeAdmin();
    const t = await transaction((tx) => requestTopup(tx, store.id, 10_000, "WHISH"));
    expect(t.reference).toMatch(/^ST-[A-Z]{2}\d{4}$/);
    expect(t.packCreditCents).toBe(11_000);

    await transaction((tx) => confirmTopup(tx, t.id, admin.id));
    const lines = await ledgerOf(store.id);
    expect(lines.map((l) => [l.type, l.amountCents, l.cashCents])).toEqual([
      ["TOPUP", 10_000, 10_000],
      ["BONUS", 1_000, 0],
    ]);
    expect(await db.store.findUniqueOrThrow({ where: { id: store.id } })).toMatchObject({
      status: "LIVE",
      pauseReason: null,
    });
    await expect(transaction((tx) => confirmTopup(tx, t.id, admin.id))).rejects.toMatchObject({
      code: "TOPUP_NOT_PENDING",
    });
    expect(await db.auditLog.count({ where: { action: "topup.confirm" } })).toBe(1);
    expect(await db.message.count({ where: { template: "topup_confirmed" } })).toBe(1);
  });

  it("rejects amounts that aren't a pack", async () => {
    const { store } = await makeStore();
    await expect(
      transaction((tx) => requestTopup(tx, store.id, 7_000, "OMT")),
    ).rejects.toMatchObject({ code: "PACK_INVALID" });
  });

  it("negative adjustments take bonus first and never exceed the balance", async () => {
    const { store } = await makeStore();
    const admin = await makeAdmin();
    await credit(store.id, "TOPUP", 1000);
    await credit(store.id, "BONUS", 200);
    await transaction((tx) =>
      addAdjustment(tx, { storeId: store.id, cents: -500, note: "Correction" }, admin.id),
    );
    expect(await getStoreMoney(db, store.id)).toMatchObject({
      available: 700,
      cash: 700,
      bonus: 0,
    });
    await expect(
      transaction((tx) =>
        addAdjustment(tx, { storeId: store.id, cents: -800, note: "Too much" }, admin.id),
      ),
    ).rejects.toMatchObject({
      code: "AMOUNT_INVALID",
    });
  });
});

describe("rule 10 · credit expiry", () => {
  it("expires credit older than 12 months, oldest first, once", async () => {
    const { store } = await makeStore({ price: 100 });
    const now = new Date("2026-12-15T12:00:00Z");
    await credit(store.id, "TOPUP", 1000, new Date("2025-11-01T12:00:00Z")); // old cash
    await credit(store.id, "TOPUP", 500, new Date("2026-06-01T12:00:00Z")); // recent cash
    await credit(store.id, "FOUNDING", 300, new Date("2025-10-01T12:00:00Z")); // old bonus
    // Spend 400 cash: comes out of the oldest cash line first.
    await db.ledgerEntry.create({
      data: {
        storeId: store.id,
        type: "LEAD_CHARGE",
        amountCents: -400,
        cashCents: -400,
        status: "FINAL",
        createdAt: new Date("2026-03-01T12:00:00Z"),
      },
    });

    const first = await transaction((tx) => expireCredit(tx, store.id, now));
    expect(first.expiredCents).toBe(600 + 300); // 1000-400 old cash left, plus all old founding credit
    const adj = (await ledgerOf(store.id)).find((e) => e.type === "ADJUSTMENT")!;
    expect(adj).toMatchObject({ amountCents: -900, cashCents: -600 });
    expect(await getStoreMoney(db, store.id, now)).toMatchObject({
      available: 500,
      cash: 500,
      bonus: 0,
    });

    const second = await transaction((tx) => expireCredit(tx, store.id, now));
    expect(second.expiredCents).toBe(0);
  });
});
