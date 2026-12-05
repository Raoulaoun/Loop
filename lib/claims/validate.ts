import { db } from "@/lib/db";
import { normalizeClaimCode } from "@/lib/codes";
import { AppError, type ErrorCode } from "@/lib/errors";
import { perkBadge } from "@/lib/perks/format";

export const VALIDATE_FAILURES_PER_HOUR = 30;

/**
 * Rule 5: a store validates a member's code. The code must belong to this store,
 * be ISSUED and not expired. Failures return a clear message and are logged.
 */
export async function validateCode(
  input: { storeId: string; userId: string; code: string; orderTotalCents: number | null },
  now = new Date(),
) {
  const code = normalizeClaimCode(input.code);
  const fail = async (reason: ErrorCode) => {
    await db.auditLog.create({
      data: {
        actorId: input.userId,
        action: "code.validate_failed",
        target: `store:${input.storeId}`,
        data: { code, reason },
      },
    });
    throw new AppError(reason);
  };

  // Rate limit (security basics): 30 failed tries per store per hour stops guessing.
  const failures = await db.auditLog.count({
    where: {
      action: "code.validate_failed",
      target: `store:${input.storeId}`,
      createdAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) },
    },
  });
  if (failures >= VALIDATE_FAILURES_PER_HOUR)
    throw new AppError("RATE_LIMITED", "Too many wrong codes in the last hour. Try again later.");

  const claim = await db.claim.findUnique({
    where: { code },
    include: { perk: true, member: { include: { user: true } } },
  });
  if (!claim) return fail("CODE_NOT_FOUND");
  if (claim.storeId !== input.storeId) return fail("CODE_OTHER_STORE");
  if (claim.status === "USED") return fail("CODE_ALREADY_USED");
  if (claim.status === "CANCELLED") return fail("CODE_CANCELLED");
  if (claim.status === "EXPIRED" || claim.expiresAt <= now) return fail("CODE_EXPIRED_CLAIM");

  // Only an ISSUED code flips to USED, so two tills can't use the same code.
  const updated = await db.claim.updateMany({
    where: { id: claim.id, status: "ISSUED" },
    data: {
      status: "USED",
      usedAt: now,
      orderTotalCents: input.orderTotalCents,
      validatedById: input.userId,
    },
  });
  if (updated.count === 0) return fail("CODE_ALREADY_USED");

  const name = claim.member.user.name ?? "Member";
  const [first, last] = name.split(/\s+/);
  return {
    code,
    perk: perkBadge(claim.perk),
    perkTitle: claim.perk.title ?? perkBadge(claim.perk),
    member: last ? `${first} ${last[0]}.` : first,
  };
}
