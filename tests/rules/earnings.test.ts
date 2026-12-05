import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import {
  computePartnerEarnings,
  markPartnerPaid,
  payableFor,
  shareCents,
} from "@/lib/partners/earnings";
import { makeAdmin, makeMember, makePartner, makeStore } from "../helpers";

// November 2026 in Beirut: 2026-10-31T22:00Z to 2026-11-30T22:00Z.
const NOV = (day: number, hour = 12) => new Date(Date.UTC(2026, 10, day, hour));

async function chargeFor(
  storeId: string,
  memberId: string,
  opts: { cash: number; bonus?: number; createdAt: Date; finalAt: Date | null },
) {
  const n = Math.random().toString(36).slice(2);
  const perk = await db.perk.create({
    data: { storeId, type: "PERCENT_OFF", value: "10", validWhere: "ONLINE", status: "LIVE" },
  });
  const claim = await db.claim.create({
    data: {
      code: `LOOP-${n.slice(0, 6)}`,
      memberId,
      perkId: perk.id,
      storeId,
      optedIn: true,
      expiresAt: NOV(30),
    },
  });
  const price = opts.cash + (opts.bonus ?? 0);
  const lead = await db.lead.create({
    data: { claimId: claim.id, storeId, memberId, priceCents: price, createdAt: opts.createdAt },
  });
  await db.ledgerEntry.create({
    data: {
      storeId,
      type: "LEAD_CHARGE",
      leadId: lead.id,
      amountCents: -price,
      cashCents: -opts.cash,
      bonusCents: -(opts.bonus ?? 0),
      status: opts.finalAt ? "FINAL" : "PENDING",
      finalAt: opts.finalAt,
      createdAt: opts.createdAt,
    },
  });
  return lead;
}

describe("rule 12 · partner earnings", () => {
  it("matches a hand calculation, including a refund and a member past 12 months", async () => {
    const partner = await makePartner({ code: "BEIRUTDEALS" });
    const { store } = await makeStore({ price: 300 });
    const { store: store2 } = await makeStore({ price: 300 });

    const maya = await makeMember({ partnerId: partner.id, joinedAt: NOV(1), activatedAt: NOV(2) });
    const elie = await makeMember({
      partnerId: partner.id,
      joinedAt: new Date("2025-10-15T12:00:00Z"),
      activatedAt: new Date("2025-10-16T12:00:00Z"),
    });
    const nour = await makeMember({ partnerId: partner.id, joinedAt: NOV(3), activatedAt: null }); // never claimed
    const other = await makeMember({ joinedAt: NOV(1), activatedAt: NOV(1) }); // no partner

    // Maya: $3.00 all cash, final in Nov → counts 300.
    await chargeFor(store.id, maya.id, { cash: 300, createdAt: NOV(3), finalAt: NOV(10) });
    // Maya: $3.00 = $1.00 cash + $2.00 bonus, final in Nov → counts 100 (cash only).
    const mixed = await chargeFor(store2.id, maya.id, {
      cash: 100,
      bonus: 200,
      createdAt: NOV(4),
      finalAt: NOV(11),
    });
    // ...then refunded in Nov → minus 100 cash.
    await db.ledgerEntry.create({
      data: {
        storeId: store2.id,
        type: "REFUND",
        leadId: mixed.id,
        amountCents: 300,
        cashCents: 100,
        bonusCents: 200,
        status: "FINAL",
        createdAt: NOV(12),
      },
    });
    // Maya: still pending at month end → not counted.
    const { store: store3 } = await makeStore({ price: 300 });
    await chargeFor(store3.id, maya.id, { cash: 300, createdAt: NOV(28), finalAt: null });
    // Elie: joined Oct 2025, charge in Nov 2026 is past 12 months → not counted.
    await chargeFor(store.id, elie.id, { cash: 300, createdAt: NOV(5), finalAt: NOV(12) });
    // Nour: not activated (shouldn't have charges, but guard anyway).
    await chargeFor(store.id, nour.id, { cash: 300, createdAt: NOV(5), finalAt: NOV(12) });
    // Someone else's member.
    await chargeFor(store.id, other.id, { cash: 300, createdAt: NOV(5), finalAt: NOV(12) });

    await computePartnerEarnings("2026-11");
    const row = await db.partnerEarning.findUniqueOrThrow({
      where: { partnerId_month: { partnerId: partner.id, month: "2026-11" } },
    });
    // Hand calculation: 300 + 100 − 100 = 300 cents revenue; 25% = 75 cents.
    expect(row.revenueCents).toBe(300);
    expect(row.shareCents).toBe(75);
    // Hold: 30 days after the end of November in Beirut (Nov 30 22:00Z + 30 days).
    expect(row.holdUntil.toISOString()).toBe("2026-12-30T22:00:00.000Z");

    // Safe to run twice.
    await computePartnerEarnings("2026-11");
    expect(await db.partnerEarning.count()).toBe(1);
  });

  it("pays store introducers their rate on cash top-ups within 12 months of going live", async () => {
    const intro = await makePartner({
      code: "CEDARGROWTH",
      type: "STORE_INTRODUCER",
      shareBps: 1000,
    });
    const { store } = await makeStore({
      introducerId: intro.id,
      liveAt: new Date("2026-01-10T12:00:00Z"),
    });
    const { store: oldStore } = await makeStore({
      introducerId: intro.id,
      liveAt: new Date("2025-06-01T12:00:00Z"),
    });
    for (const [s, pay, ref] of [
      [store, 10_000, "ST-AA0001"],
      [store, 25_000, "ST-AA0002"],
      [oldStore, 10_000, "ST-AA0003"],
    ] as const) {
      await db.topupRequest.create({
        data: {
          storeId: s.id,
          reference: ref,
          packPayCents: pay,
          packCreditCents: pay,
          method: "WHISH",
          status: "CONFIRMED",
          confirmedAt: NOV(15),
        },
      });
    }
    await computePartnerEarnings("2026-11");
    const row = await db.partnerEarning.findFirstOrThrow({ where: { partnerId: intro.id } });
    expect(row).toMatchObject({ revenueCents: 35_000, shareCents: 3_500 });
  });

  it("pays out only past the hold and from the minimum; smaller amounts roll over", async () => {
    const admin = await makeAdmin();
    const partner = await makePartner();
    const after = new Date("2027-02-10T12:00:00Z");
    await db.partnerEarning.create({
      data: {
        partnerId: partner.id,
        month: "2026-11",
        revenueCents: 6000,
        shareCents: 1500,
        holdUntil: new Date("2026-12-30T22:00:00Z"),
      },
    });
    expect((await payableFor(partner.id, after)).payable).toBe(false); // $15 < $25
    await expect(markPartnerPaid(partner.id, admin.id, after)).rejects.toMatchObject({
      code: "NOTHING_TO_PAY",
    });

    await db.partnerEarning.create({
      data: {
        partnerId: partner.id,
        month: "2026-12",
        revenueCents: 6000,
        shareCents: 1500,
        holdUntil: new Date("2027-01-30T22:00:00Z"),
      },
    });
    const due = await payableFor(partner.id, after);
    expect(due).toMatchObject({ dueCents: 3000, payable: true });
    await markPartnerPaid(partner.id, admin.id, after);
    expect(await db.partnerEarning.count({ where: { paidAt: null } })).toBe(0);
    const msg = await db.message.findFirstOrThrow({ where: { template: "partner_paid" } });
    expect((msg.payload as { vars: Record<string, string> }).vars).toEqual({
      amount: "30.00",
      month: "November 2026 to December 2026",
    });
  });

  it("rounds shares down to the cent", () => {
    expect(shareCents(333, 2500)).toBe(83);
    expect(shareCents(-333, 2500)).toBe(-83);
  });
});
