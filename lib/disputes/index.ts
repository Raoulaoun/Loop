import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import type { DisputeReason } from "@/lib/generated/prisma/client";
import { AppError } from "@/lib/errors";
import { refundLead } from "@/lib/ledger";
import { getSetting } from "@/lib/settings";
import { lockStore, transaction, type Tx } from "@/lib/tx";
import { dispatch, numberLooksWrong, queueMessage } from "@/lib/whatsapp";
import { ownerPhones } from "@/lib/ledger/store-state";

export const DISPUTE_REASONS: Record<DisputeReason, string> = {
  WRONG_NUMBER: "Wrong number",
  NO_REPLY: "No reply",
  DUPLICATE: "Duplicate",
  OTHER: "Other",
};

/**
 * Rule 7: a store flags a lead, once, within the pending window.
 * If the WhatsApp check for the number fails, the flag is accepted automatically.
 */
export async function flagLead(
  input: { storeId: string; leadId: string; reason: DisputeReason; note?: string; userId: string },
  now = new Date(),
) {
  const lead = await db.lead.findUnique({
    where: { id: input.leadId },
    include: { member: { include: { user: true } }, dispute: true },
  });
  if (!lead || lead.storeId !== input.storeId) throw new AppError("LEAD_NOT_FOUND");
  if (lead.dispute) throw new AppError("ALREADY_FLAGGED");
  if (lead.priceCents === 0)
    throw new AppError(
      "INVALID_INPUT",
      "Free Christmas leads cost nothing, so there's no charge to refund.",
    );

  const result = await transaction(async (tx) => {
    const days = await getSetting(tx, "pendingDays");
    if (now.getTime() - lead.createdAt.getTime() > days * 24 * 60 * 60 * 1000)
      throw new AppError("FLAG_WINDOW_OVER");
    const exists = await tx.dispute.findUnique({ where: { leadId: lead.id } });
    if (exists) throw new AppError("ALREADY_FLAGGED");
    const dispute = await tx.dispute.create({
      data: {
        leadId: lead.id,
        reason: input.reason,
        note: input.note?.trim() || null,
        createdAt: now,
      },
    });
    const wrong = await numberLooksWrong(tx, lead.member.user.phone);
    let messageIds: string[] = [];
    if (wrong) messageIds = await decide(tx, dispute.id, true, null, now, "WhatsApp check failed");
    return { disputeId: dispute.id, autoAccepted: wrong, messageIds };
  });
  await dispatch(result.messageIds);
  return result;
}

async function decide(
  tx: Tx,
  disputeId: string,
  accept: boolean,
  adminId: string | null,
  now: Date,
  why?: string,
): Promise<string[]> {
  const dispute = await tx.dispute.findUniqueOrThrow({
    where: { id: disputeId },
    include: { lead: { include: { member: { include: { user: true } } } } },
  });
  await lockStore(tx, dispute.lead.storeId);
  const updated = await tx.dispute.updateMany({
    where: { id: disputeId, status: "OPEN" },
    data: { status: accept ? "ACCEPTED" : "REJECTED", decidedById: adminId, decidedAt: now },
  });
  if (updated.count === 0) throw new AppError("DISPUTE_NOT_OPEN");
  const ids: string[] = [];
  if (accept) ids.push(...(await refundLead(tx, dispute.leadId, adminId, now)));
  await audit(tx, adminId, accept ? "dispute.accept" : "dispute.reject", `dispute:${disputeId}`, {
    leadId: dispute.leadId,
    why,
  });
  const member = dispute.lead.member.user.name ?? "a member";
  for (const to of await ownerPhones(tx, dispute.lead.storeId)) {
    ids.push(
      await queueMessage(tx, {
        to,
        template: "dispute_result",
        vars: { member, result: accept ? "accepted, credit refunded" : "not accepted" },
      }),
    );
  }
  return ids;
}

/** Admin accepts (refund) or rejects (charge stands) an open flag. */
export async function decideDispute(
  disputeId: string,
  accept: boolean,
  adminId: string,
  now = new Date(),
) {
  const ids = await transaction((tx) => decide(tx, disputeId, accept, adminId, now));
  await dispatch(ids);
}
