import { CHRISTMAS_NOTE, isChristmasFree, OWN_CLIENT_NOTE } from "@/lib/christmas";
import { getSetting } from "@/lib/settings";
import type { Tx } from "@/lib/tx";
import { queueMessage } from "@/lib/whatsapp";
import { cannotPayReason, getStoreMoney } from "./balance";
import { ownerPhones, refreshStoreState } from "./store-state";

export type ChargeResult =
  | { charged: true; leadId: string; cashCents: number; bonusCents: number; messageIds: string[] }
  | { charged: false; reason: "ALREADY_LEAD" | "BALANCE" | "BUDGET"; messageIds: string[] };

/**
 * Rule 3: charge a lead for an opted-in claim.
 * The caller must hold the store row lock (lockStore) in the same transaction.
 */
export async function chargeLead(
  tx: Tx,
  claim: { id: string; storeId: string; memberId: string },
  now = new Date(),
): Promise<ChargeResult> {
  // 1. A store pays once per member.
  const existing = await tx.lead.findUnique({
    where: { storeId_memberId: { storeId: claim.storeId, memberId: claim.memberId } },
  });
  if (existing) return { charged: false, reason: "ALREADY_LEAD", messageIds: [] };

  // 2. Enough credit and budget? If not: no charge, pause the store. The claim and consent stand.
  //    Inside the Christmas window every lead is free, so neither can block it.
  //    A member who joined through this store's own link is its client: free for it, always.
  const store = await tx.store.findUniqueOrThrow({ where: { id: claim.storeId } });
  const { storeId: joinedVia } = await tx.member.findUniqueOrThrow({
    where: { id: claim.memberId },
    select: { storeId: true },
  });
  const ownClient = joinedVia === store.id;
  const free = ownClient || (await isChristmasFree(tx, now));
  const money = await getStoreMoney(tx, store.id, now);
  const reason = cannotPayReason(store, money, free);
  if (reason) {
    return { charged: false, reason, messageIds: await refreshStoreState(tx, store.id, { now }) };
  }

  // 3. Cash first; bonus and founding credit are spent last. A free lead spends neither.
  const price = free ? 0 : store.leadPriceCents;
  const cashPart = Math.min(price, Math.max(0, money.cash));
  const bonusPart = price - cashPart;

  // 4. Lead and PENDING charge. A free lead's $0.00 line is FINAL at once: nothing to flag or settle.
  const lead = await tx.lead.create({
    data: {
      claimId: claim.id,
      storeId: store.id,
      memberId: claim.memberId,
      priceCents: price,
      createdAt: now,
    },
  });
  await tx.ledgerEntry.create({
    data: {
      storeId: store.id,
      type: "LEAD_CHARGE",
      amountCents: free ? 0 : -price,
      cashCents: free ? 0 : -cashPart,
      bonusCents: free ? 0 : -bonusPart,
      status: free ? "FINAL" : "PENDING",
      finalAt: free ? now : null,
      note: ownClient ? OWN_CLIENT_NOTE : free ? CHRISTMAS_NOTE : null,
      leadId: lead.id,
      createdAt: now,
    },
  });

  const messageIds: string[] = [];
  // Tell the owners (only when alerts are on).
  if (store.alertsOn) {
    const member = await tx.member.findUniqueOrThrow({
      where: { id: claim.memberId },
      include: { user: true },
    });
    const perk = await tx.claim.findUniqueOrThrow({
      where: { id: claim.id },
      include: { perk: true },
    });
    for (const to of await ownerPhones(tx, store.id)) {
      messageIds.push(
        await queueMessage(tx, {
          to,
          template: "store_new_lead",
          vars: {
            member: member.user.name ?? "A member",
            perk: perk.perk.title ?? perk.perk.value,
          },
        }),
      );
    }
  }

  // 5. Re-check: pause if the store can't pay for the next lead.
  messageIds.push(...(await refreshStoreState(tx, store.id, { now })));
  return { charged: true, leadId: lead.id, cashCents: cashPart, bonusCents: bonusPart, messageIds };
}

/** Rule 7: refund a lead's charge with the same cash/bonus split. Idempotent. */
export async function refundLead(
  tx: Tx,
  leadId: string,
  actorId: string | null,
  now = new Date(),
): Promise<string[]> {
  const charge = await tx.ledgerEntry.findUnique({
    where: { leadId_type: { leadId, type: "LEAD_CHARGE" } },
  });
  if (!charge) throw new Error(`No charge for lead ${leadId}`);
  if (charge.amountCents === 0) return []; // a free (Christmas) lead: nothing to refund
  const already = await tx.ledgerEntry.findUnique({
    where: { leadId_type: { leadId, type: "REFUND" } },
  });
  if (already) return [];
  await tx.ledgerEntry.create({
    data: {
      storeId: charge.storeId,
      type: "REFUND",
      amountCents: -charge.amountCents,
      cashCents: -charge.cashCents,
      bonusCents: -charge.bonusCents,
      status: "FINAL",
      leadId,
      note: "Flagged lead accepted",
      finalAt: now,
      createdById: actorId,
      createdAt: now,
    },
  });
  return refreshStoreState(tx, charge.storeId, { now, resumeText: "a flagged lead was refunded" });
}

/** Rule 8: PENDING charges older than the pending window with no open dispute become FINAL. Safe to run twice. */
export async function finaliseCharges(tx: Tx, now = new Date()): Promise<number> {
  const days = await getSetting(tx, "pendingDays");
  const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return tx.$executeRaw`
    UPDATE "LedgerEntry" e SET status = 'FINAL', "finalAt" = ${now}
    WHERE e.type = 'LEAD_CHARGE' AND e.status = 'PENDING' AND e."createdAt" <= ${cutoff}
      AND NOT EXISTS (SELECT 1 FROM "Dispute" d WHERE d."leadId" = e."leadId" AND d.status = 'OPEN')`;
}
