import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { runJob } from "@/lib/jobs";
import { applyStatuses } from "@/lib/whatsapp/statuses";
import { claimPerk } from "@/lib/claims/claim";
import { credit, makeMember, makePerk, makeStore } from "../helpers";

describe("scheduled jobs (safe to run twice)", () => {
  it("expire-claims and end-perks", async () => {
    const { store } = await makeStore();
    await credit(store.id, "TOPUP", 5000);
    const perk = await makePerk(store.id);
    const member = await makeMember();
    const { claim } = await claimPerk(member.id, perk.id, false);
    const later = new Date(claim.expiresAt.getTime() + 1000);
    expect(await runJob("expire-claims", later)).toEqual({ expired: 1 });
    expect(await runJob("expire-claims", later)).toEqual({ expired: 0 });
    await db.perk.update({ where: { id: perk.id }, data: { endsAt: new Date(Date.now() - 1000) } });
    expect(await runJob("end-perks")).toEqual({ ended: 1 });
    expect((await db.perk.findUniqueOrThrow({ where: { id: perk.id } })).status).toBe("ENDED");
    expect(await db.auditLog.count({ where: { action: "job.expire-claims" } })).toBe(2);
  });

  it("budget-reset lifts BUDGET pauses in a new month", async () => {
    const { store } = await makeStore({ price: 100, cap: 100 });
    await credit(store.id, "TOPUP", 5000);
    await db.store.update({
      where: { id: store.id },
      data: { status: "PAUSED", pauseReason: "BUDGET" },
    });
    // No spend this month, so the store can pay again.
    expect(await runJob("budget-reset")).toEqual({ checked: 1, resumed: 1 });
    expect((await db.store.findUniqueOrThrow({ where: { id: store.id } })).status).toBe("LIVE");
  });

  it("low-balance alerts fire once per top-up and level", async () => {
    const { store } = await makeStore({ price: 100 });
    const t = await db.topupRequest.create({
      data: {
        storeId: store.id,
        reference: "ST-TT0001",
        packPayCents: 5000,
        packCreditCents: 5000,
        method: "WHISH",
        status: "CONFIRMED",
        confirmedAt: new Date(),
      },
    });
    await credit(store.id, "TOPUP", 900); // 18% of the last pack left
    expect(await runJob("low-balance-alerts")).toEqual({ sent: 1 });
    expect(await runJob("low-balance-alerts")).toEqual({ sent: 0 });
    const m = await db.message.findFirstOrThrow({ where: { template: "store_low_balance" } });
    expect(m.payload).toMatchObject({ vars: { amount: "9.00" }, meta: { level: "low" } });
    expect(m.payload).toMatchObject({ meta: { topupId: t.id } });
  });

  it("cleanup removes old used verifications and expired sessions only", async () => {
    const old = new Date(Date.now() - 8 * 86_400_000);
    await db.phoneVerification.createMany({
      data: [
        { phone: "+99900000001", codeHash: "x", expiresAt: old, createdAt: old, usedAt: old },
        { phone: "+99900000002", codeHash: "x", expiresAt: new Date(Date.now() + 60_000) },
      ],
    });
    const r = await runJob("cleanup");
    expect(r.verifications).toBe(1);
    expect(await db.phoneVerification.count()).toBe(1);
  });
});

describe("WhatsApp delivery statuses", () => {
  it("only move forward", async () => {
    const m = await db.message.create({
      data: {
        toPhone: "+99900000003",
        sender: "LOOP",
        template: "auth_code",
        payload: {},
        status: "SENT",
        providerId: "wamid.1",
      },
    });
    expect(await applyStatuses([{ providerId: "wamid.1", status: "READ" }])).toBe(1);
    expect(
      await applyStatuses([
        { providerId: "wamid.1", status: "DELIVERED" },
        { providerId: "wamid.1", status: "FAILED" },
      ]),
    ).toBe(0);
    expect((await db.message.findUniqueOrThrow({ where: { id: m.id } })).status).toBe("READ");
    expect(await applyStatuses([{ providerId: "unknown", status: "READ" }])).toBe(0);
  });
});
