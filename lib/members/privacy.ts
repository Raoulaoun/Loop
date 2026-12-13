import { audit } from "@/lib/audit";
import { deletedPhoneMarker } from "@/lib/attribution/resolve";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { renderTemplate, type TemplateName } from "@/lib/whatsapp/templates";
import { transaction } from "@/lib/tx";

// Privacy section: export a member's data, delete on request, block abuse.

/** Profile, consents, claims and messages as one JSON document. Logged. */
export async function exportMember(memberId: string, adminId: string) {
  const member = await db.member.findUnique({
    where: { id: memberId },
    include: {
      user: true,
      consents: { include: { store: { select: { name: true } } }, orderBy: { givenAt: "asc" } },
      claims: {
        include: { perk: true, store: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      },
      partner: { select: { displayName: true, code: true } },
      referrer: { select: { inviteCode: true } },
    },
  });
  if (!member) throw new AppError("MEMBER_NOT_FOUND");
  const messages = await db.message.findMany({
    where: { toPhone: member.user.phone },
    orderBy: { createdAt: "asc" },
  });
  await db.auditLog.create({
    data: { actorId: adminId, action: "member.export", target: `member:${memberId}` },
  });
  return {
    exportedAt: new Date().toISOString(),
    profile: {
      name: member.user.name,
      phone: member.user.phone,
      email: member.user.email,
      memberNo: member.memberNo,
      inviteCode: member.inviteCode,
      area: member.area,
      ageBand: member.ageBand,
      interests: member.interests,
      joinedAt: member.joinedAt,
      activatedAt: member.activatedAt,
      source: {
        type: member.sourceType,
        code: member.sourceCode,
        partner: member.partner?.displayName ?? null,
        referredBy: member.referrer?.inviteCode ?? null,
      },
    },
    consents: member.consents.map((c) => ({
      scope: c.scope,
      store: c.store?.name ?? null,
      wording: c.wording,
      version: c.wordingVer,
      givenAt: c.givenAt,
      withdrawnAt: c.withdrawnAt,
    })),
    claims: member.claims.map((c) => ({
      store: c.store.name,
      perk: c.perk.title ?? `${c.perk.type} ${c.perk.value}`,
      code: c.code,
      status: c.status,
      optedIn: c.optedIn,
      claimedAt: c.createdAt,
      expiresAt: c.expiresAt,
      usedAt: c.usedAt,
    })),
    messages: messages.map((m) => ({
      template: m.template,
      text: renderTemplate(
        m.template as TemplateName,
        (m.payload as { vars?: Record<string, string> })?.vars ?? {},
      ),
      status: m.status,
      sentAt: m.createdAt,
    })),
  };
}

/**
 * Delete on request: mark deletedAt, end sessions, withdraw consents, then
 * anonymise name and phone (a hash of the number blocks reusing referrals).
 * Ledger and lead rows stay for accounting.
 */
export async function deleteMemberUser(userId: string, adminId: string, now = new Date()) {
  return transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      include: { member: true, stores: true, partner: true },
    });
    if (!user) throw new AppError("MEMBER_NOT_FOUND");
    if (user.deletedAt) throw new AppError("INVALID_INPUT", "Already deleted.");
    if (user.roles.includes("ADMIN"))
      throw new AppError("FORBIDDEN", "Remove the admin role before deleting this account.");
    await tx.session.deleteMany({ where: { userId } });
    if (user.member) {
      await tx.consent.updateMany({
        where: { memberId: user.member.id, withdrawnAt: null },
        data: { withdrawnAt: now },
      });
      await tx.member.update({
        where: { id: user.member.id },
        data: { area: null, ageBand: null, interests: [], deviceId: null },
      });
    }
    await tx.storeUser.deleteMany({ where: { userId } });
    if (user.partner)
      await tx.partner.update({
        where: { id: user.partner.id },
        data: {
          userId: null,
          status: user.partner.status === "APPROVED" ? "PAUSED" : user.partner.status,
          payoutInfo: null,
        },
      });
    await tx.phoneVerification.deleteMany({ where: { phone: user.phone } });
    await tx.memberSignup.deleteMany({ where: { OR: [{ userId }, { phone: user.phone }] } });
    await tx.message.updateMany({
      where: { toPhone: user.phone },
      data: { toPhone: deletedPhoneMarker(user.phone), payload: {} },
    });
    await tx.user.update({
      where: { id: userId },
      data: {
        name: null,
        email: null,
        phone: deletedPhoneMarker(user.phone),
        roles: [],
        deletedAt: now,
      },
    });
    await audit(tx, adminId, "member.delete", `user:${userId}`, {
      memberId: user.member?.id ?? null,
    });
  });
}

/** Block or unblock a user: blocked users can't sign in or claim. Ends their sessions. */
export async function setBlocked(
  userId: string,
  blocked: boolean,
  adminId: string,
  now = new Date(),
) {
  return transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user) throw new AppError("MEMBER_NOT_FOUND");
    if (blocked && user.roles.includes("ADMIN"))
      throw new AppError("FORBIDDEN", "Admins can't be blocked.");
    await tx.user.update({ where: { id: userId }, data: { blockedAt: blocked ? now : null } });
    if (blocked) await tx.session.deleteMany({ where: { userId } });
    await audit(tx, adminId, blocked ? "user.block" : "user.unblock", `user:${userId}`);
  });
}
