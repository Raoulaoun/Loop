import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import { normalizePhone } from "@/lib/phone";
import { transaction } from "@/lib/tx";

/** Unverified member sign-ups per IP and hour (the same limit as WhatsApp codes). */
const MAX_SIGNUPS_PER_IP_PER_HOUR = 10;
/** A second tap with the same number within this window updates the same row. */
const SAME_NUMBER_WINDOW_MS = 24 * 3_600_000;

/**
 * A `?src=` tag (post, ad or poster): trimmed, letters, digits, `_ . -` only, up to 100
 * characters, lower case. Anything else is dropped (null), never stored or echoed.
 */
export const SRC_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;
export function normalizeSrc(src: string | null | undefined): string | null {
  const s = src?.trim();
  return s && SRC_PATTERN.test(s) ? s.toLowerCase() : null;
}

/**
 * Member sign-up, step 1 (/join): "Get in and explore perks" was tapped. The name, number,
 * `src` and time are saved at once as unverified, before the WhatsApp code is sent, so
 * people who never enter the code still show up. Tapping again with the same number (or
 * "Change number" on the code screen, `replaceId`) updates the same row instead of adding one.
 */
export async function startMemberSignup(
  input: {
    name: string;
    phone: string;
    src?: string | null;
    ip?: string | null;
    replaceId?: string | null;
  },
  now = new Date(),
) {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw new AppError("NAME_REQUIRED", undefined, { fields: { name: "Add your name." } });
  const phone = normalizePhone(input.phone);
  if (!phone)
    throw new AppError("PHONE_INVALID", undefined, {
      fields: { phone: ERROR_MESSAGES.PHONE_INVALID },
    });
  const src = normalizeSrc(input.src);

  return transaction(async (tx) => {
    const existing =
      (input.replaceId
        ? await tx.memberSignup.findFirst({ where: { id: input.replaceId, verifiedAt: null } })
        : null) ??
      (await tx.memberSignup.findFirst({
        where: {
          phone,
          verifiedAt: null,
          createdAt: { gt: new Date(now.getTime() - SAME_NUMBER_WINDOW_MS) },
        },
        orderBy: { createdAt: "desc" },
      }));
    if (existing)
      return tx.memberSignup.update({
        where: { id: existing.id },
        // Keep the first source we saw unless this tap brought one.
        data: { name, phone, src: src ?? existing.src, ip: input.ip ?? existing.ip },
      });
    if (input.ip) {
      const recent = await tx.memberSignup.count({
        where: { ip: input.ip, createdAt: { gt: new Date(now.getTime() - 3_600_000) } },
      });
      if (recent >= MAX_SIGNUPS_PER_IP_PER_HOUR) throw new AppError("RATE_LIMITED");
    }
    return tx.memberSignup.create({
      data: { name, phone, src, ip: input.ip ?? null, createdAt: now },
    });
  });
}

/**
 * Member sign-up, step 2: the code for the sign-up's number was confirmed by `userId`.
 * Marks the row verified and links the user. Safe to repeat.
 */
export async function verifyMemberSignup(signupId: string, userId: string, now = new Date()) {
  return transaction(async (tx) => {
    const [signup, user] = await Promise.all([
      tx.memberSignup.findUnique({ where: { id: signupId } }),
      tx.user.findUniqueOrThrow({ where: { id: userId } }),
    ]);
    if (!signup) throw new AppError("NOT_FOUND", "That sign-up wasn't found.");
    if (signup.verifiedAt) {
      if (signup.userId === userId) return signup;
      throw new AppError("FORBIDDEN");
    }
    if (!user.verifiedAt || user.phone !== signup.phone) throw new AppError("FORBIDDEN");
    return tx.memberSignup.update({
      where: { id: signupId },
      data: { verifiedAt: now, userId },
    });
  });
}
