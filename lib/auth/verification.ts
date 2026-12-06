import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { dispatch, isDevProvider, queueMessage } from "@/lib/whatsapp";
import { hmac, safeEqual } from "./secret";

// Sign-in with a WhatsApp code (docs/loop-build-spec.md, "Sign-in flow").

export const CODE_TTL_MS = 10 * 60 * 1000;
export const MAX_ATTEMPTS = 5;
export const MAX_PER_PHONE_PER_HOUR = 3;
export const MAX_PER_IP_PER_HOUR = 10;

const hashCode = (phone: string, code: string) => hmac(`otp:${phone}:${code}`);

/**
 * Send a 6-digit code to `rawPhone`. Returns the normalised number, and the code
 * itself only in local development with the dev provider (shown on screen).
 */
export async function requestCode(rawPhone: string, ip: string | null, now = new Date()) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AppError("PHONE_INVALID");

  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  const [byPhone, byIp] = await Promise.all([
    db.phoneVerification.count({ where: { phone, createdAt: { gt: hourAgo } } }),
    ip
      ? db.phoneVerification.count({ where: { ip, createdAt: { gt: hourAgo } } })
      : Promise.resolve(0),
  ]);
  if (byPhone >= MAX_PER_PHONE_PER_HOUR || byIp >= MAX_PER_IP_PER_HOUR)
    throw new AppError("RATE_LIMITED");

  const blocked = await db.user.findUnique({ where: { phone }, select: { blockedAt: true } });
  if (blocked?.blockedAt) throw new AppError("USER_BLOCKED");

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const { verificationId, messageId } = await db.$transaction(async (tx) => {
    const v = await tx.phoneVerification.create({
      data: {
        phone,
        ip,
        codeHash: hashCode(phone, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_MS),
        createdAt: now,
      },
    });
    const messageId = await queueMessage(tx, { to: phone, template: "auth_code", vars: { code } });
    return { verificationId: v.id, messageId };
  });
  await dispatch([messageId]);
  const sent = await db.message.findUnique({ where: { id: messageId }, select: { status: true } });
  if (sent?.status === "FAILED") {
    // The code never left: don't let it count towards the hourly limit.
    await db.phoneVerification.delete({ where: { id: verificationId } });
    throw new AppError("WHATSAPP_UNAVAILABLE");
  }

  const showCode = isDevProvider() && process.env.NODE_ENV !== "production";
  return { phone, devCode: showCode ? code : undefined };
}

/**
 * Check a code. On success marks the number verified and returns the user
 * (created if new, with no roles: roles come from /join, /store/signup or admin).
 */
export async function checkCode(rawPhone: string, rawCode: string, now = new Date()) {
  const phone = normalizePhone(rawPhone);
  if (!phone) throw new AppError("PHONE_INVALID");
  const code = rawCode.replace(/\D/g, "");

  const v = await db.phoneVerification.findFirst({
    where: { phone, usedAt: null },
    orderBy: { createdAt: "desc" },
  });
  if (!v || v.expiresAt <= now) throw new AppError("CODE_EXPIRED");
  if (v.attempts >= MAX_ATTEMPTS) throw new AppError("CODE_TOO_MANY_ATTEMPTS");

  if (code.length !== 6 || !safeEqual(hashCode(phone, code), v.codeHash)) {
    const updated = await db.phoneVerification.update({
      where: { id: v.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError(updated.attempts >= MAX_ATTEMPTS ? "CODE_TOO_MANY_ATTEMPTS" : "CODE_WRONG");
  }

  return db.$transaction(async (tx) => {
    // Mark used only if still unused, so the same code can't sign in twice.
    const used = await tx.phoneVerification.updateMany({
      where: { id: v.id, usedAt: null },
      data: { usedAt: now },
    });
    if (used.count === 0) throw new AppError("CODE_EXPIRED");
    const existing = await tx.user.findUnique({ where: { phone } });
    if (existing?.blockedAt || existing?.deletedAt) throw new AppError("USER_BLOCKED");
    if (existing) {
      return existing.verifiedAt
        ? existing
        : tx.user.update({ where: { id: existing.id }, data: { verifiedAt: now } });
    }
    return tx.user.create({ data: { phone, roles: [], verifiedAt: now } });
  });
}
