import { audit } from "@/lib/audit";
import { isValidPartnerCode, normalizePartnerCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import type { PartnerType } from "@/lib/generated/prisma/client";
import { getSetting } from "@/lib/settings";
import { transaction } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";

export const PARTNER_TYPES: { value: PartnerType; label: string; hint: string }[] = [
  { value: "CREATOR", label: "Creator", hint: "You bring members with your code or link." },
  {
    value: "STORE_INTRODUCER",
    label: "Store introducer",
    hint: "You bring stores that join Loop.",
  },
];

export const partnerLink = (code: string) => `${process.env.APP_URL ?? ""}/r/${code}`;

/** /earn: a verified user applies as a partner. One partner record per user. */
export async function applyPartner(
  userId: string,
  input: {
    type: PartnerType;
    displayName: string;
    link?: string;
    audience?: string;
    name?: string;
  },
) {
  return transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: userId },
      include: { partner: true },
    });
    if (!user.verifiedAt) throw new AppError("NOT_SIGNED_IN");
    if (user.partner) throw new AppError("ALREADY_APPLIED");
    if (!user.name && input.name)
      await tx.user.update({ where: { id: userId }, data: { name: input.name } });
    return tx.partner.create({
      data: {
        userId,
        type: input.type,
        displayName: input.displayName.trim().slice(0, 80),
        link: input.link?.trim() || null,
        audience: input.audience?.trim().slice(0, 500) || null,
      },
    });
  });
}

/**
 * Admin approves an application: sets the code, the share for this partner
 * (introducers default to the introducer rate in Settings, creators to the
 * partner rate) and the months, adds the PARTNER role, sends partner_approved.
 */
export async function approvePartner(
  partnerId: string,
  input: { code: string; shareBps?: number; months?: number },
  adminId: string,
) {
  const code = normalizePartnerCode(input.code);
  if (!isValidPartnerCode(code)) throw new AppError("PARTNER_CODE_INVALID");
  const { messageIds, partner } = await transaction(async (tx) => {
    const partner = await tx.partner.findUnique({
      where: { id: partnerId },
      include: { user: true },
    });
    if (!partner) throw new AppError("PARTNER_NOT_FOUND");
    const clash =
      (await tx.partner.findFirst({ where: { code, NOT: { id: partnerId } } })) ||
      (await tx.member.findUnique({ where: { inviteCode: code } }));
    if (clash) throw new AppError("PARTNER_CODE_TAKEN");
    const isIntro = partner.type === "STORE_INTRODUCER";
    const shareBps =
      input.shareBps ?? (await getSetting(tx, isIntro ? "introducerShareBps" : "partnerShareBps"));
    const months =
      input.months ?? (await getSetting(tx, isIntro ? "introducerMonths" : "partnerMonths"));
    if (!Number.isInteger(shareBps) || shareBps < 0 || shareBps > 10_000)
      throw new AppError("INVALID_INPUT", "The share must be between 0% and 100%.");
    if (!Number.isInteger(months) || months < 1 || months > 120)
      throw new AppError("INVALID_INPUT", "Months must be between 1 and 120.");
    const updated = await tx.partner.update({
      where: { id: partnerId },
      data: { code, shareBps, months, status: "APPROVED" },
    });
    const ids: string[] = [];
    if (partner.user) {
      if (!partner.user.roles.includes("PARTNER"))
        await tx.user.update({
          where: { id: partner.user.id },
          data: { roles: { push: "PARTNER" } },
        });
      ids.push(
        await queueMessage(tx, {
          to: partner.user.phone,
          template: "partner_approved",
          vars: { code, link: partnerLink(code) },
        }),
      );
    }
    await audit(tx, adminId, "partner.approve", `partner:${partnerId}`, {
      code,
      shareBps,
      months,
      previous: partner.status,
    });
    return { messageIds: ids, partner: updated };
  });
  await dispatch(messageIds);
  return partner;
}

/** Admin changes an approved partner's share or months. Applies to months not yet computed. */
export async function updatePartnerTerms(
  partnerId: string,
  input: { shareBps: number; months: number },
  adminId: string,
) {
  if (!Number.isInteger(input.shareBps) || input.shareBps < 0 || input.shareBps > 10_000)
    throw new AppError("INVALID_INPUT", "The share must be between 0% and 100%.");
  if (!Number.isInteger(input.months) || input.months < 1 || input.months > 120)
    throw new AppError("INVALID_INPUT", "Months must be between 1 and 120.");
  return transaction(async (tx) => {
    const p = await tx.partner.findUnique({ where: { id: partnerId } });
    if (!p) throw new AppError("PARTNER_NOT_FOUND");
    await tx.partner.update({ where: { id: partnerId }, data: input });
    await audit(tx, adminId, "partner.terms", `partner:${partnerId}`, {
      from: { shareBps: p.shareBps, months: p.months },
      to: input,
    });
  });
}

/** Decline an application, pause or resume a partner. A paused partner's code stops attributing new members. */
export async function setPartnerStatus(
  partnerId: string,
  status: "DECLINED" | "PAUSED" | "APPROVED",
  adminId: string,
) {
  return transaction(async (tx) => {
    const p = await tx.partner.findUnique({ where: { id: partnerId } });
    if (!p) throw new AppError("PARTNER_NOT_FOUND");
    if (status === "APPROVED" && !p.code)
      throw new AppError("INVALID_INPUT", "Approve the application with a code first.");
    await tx.partner.update({ where: { id: partnerId }, data: { status } });
    await audit(tx, adminId, `partner.${status.toLowerCase()}`, `partner:${partnerId}`, {
      previous: p.status,
    });
  });
}
