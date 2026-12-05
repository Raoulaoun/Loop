import { describe, expect, it } from "vitest";
import { claimPerk } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { decideDispute, flagLead } from "@/lib/disputes";
import { getStoreMoney } from "@/lib/ledger";
import { credit, makeAdmin, makeMember, makePerk, makeStore } from "../helpers";

async function leadAt(at = new Date()) {
  const { store, owner } = await makeStore({ price: 150 });
  await credit(store.id, "TOPUP", 100);
  await credit(store.id, "BONUS", 1000);
  const perk = await makePerk(store.id);
  const m = await makeMember();
  const res = await claimPerk(m.id, perk.id, true, at);
  if (!res.charge?.charged) throw new Error("not charged");
  return { store, owner, member: m, leadId: res.charge.leadId };
}

describe("rule 7 · disputes", () => {
  it("lets a store flag a lead once, within 7 days", async () => {
    const { store, owner, leadId } = await leadAt();
    await flagLead({ storeId: store.id, leadId, reason: "NO_REPLY", userId: owner.id });
    await expect(
      flagLead({ storeId: store.id, leadId, reason: "NO_REPLY", userId: owner.id }),
    ).rejects.toMatchObject({ code: "ALREADY_FLAGGED" });

    const old = await leadAt(new Date(Date.now() - 8 * 86_400_000));
    await expect(
      flagLead({
        storeId: old.store.id,
        leadId: old.leadId,
        reason: "NO_REPLY",
        userId: old.owner.id,
      }),
    ).rejects.toMatchObject({
      code: "FLAG_WINDOW_OVER",
    });
    await expect(
      flagLead({ storeId: old.store.id, leadId, reason: "NO_REPLY", userId: old.owner.id }),
    ).rejects.toMatchObject({
      code: "LEAD_NOT_FOUND",
    });
  });

  it("accepting refunds the same cash and bonus split; rejecting keeps the charge", async () => {
    const admin = await makeAdmin();
    const a = await leadAt();
    const { disputeId } = await flagLead({
      storeId: a.store.id,
      leadId: a.leadId,
      reason: "WRONG_NUMBER",
      userId: a.owner.id,
    });
    await decideDispute(disputeId, true, admin.id);
    const refund = await db.ledgerEntry.findFirstOrThrow({
      where: { leadId: a.leadId, type: "REFUND" },
    });
    expect(refund).toMatchObject({
      amountCents: 150,
      cashCents: 100,
      bonusCents: 50,
      status: "FINAL",
    });
    expect((await getStoreMoney(db, a.store.id)).available).toBe(1100);
    await expect(decideDispute(disputeId, false, admin.id)).rejects.toMatchObject({
      code: "DISPUTE_NOT_OPEN",
    });

    const b = await leadAt();
    const flagged = await flagLead({
      storeId: b.store.id,
      leadId: b.leadId,
      reason: "OTHER",
      note: "Not interested",
      userId: b.owner.id,
    });
    await decideDispute(flagged.disputeId, false, admin.id);
    expect(await db.ledgerEntry.count({ where: { leadId: b.leadId, type: "REFUND" } })).toBe(0);
    expect(await db.message.count({ where: { template: "dispute_result" } })).toBe(2);
    expect(
      await db.auditLog.count({ where: { action: { in: ["dispute.accept", "dispute.reject"] } } }),
    ).toBe(2);
  });

  it("accepts automatically when WhatsApp couldn't reach the number", async () => {
    const { store, owner, member, leadId } = await leadAt();
    await db.message.updateMany({
      where: { toPhone: member.user.phone },
      data: { status: "FAILED" },
    });
    const res = await flagLead({
      storeId: store.id,
      leadId,
      reason: "WRONG_NUMBER",
      userId: owner.id,
    });
    expect(res.autoAccepted).toBe(true);
    expect((await db.dispute.findUniqueOrThrow({ where: { id: res.disputeId } })).status).toBe(
      "ACCEPTED",
    );
    expect(await db.ledgerEntry.count({ where: { leadId, type: "REFUND" } })).toBe(1);
  });
});
