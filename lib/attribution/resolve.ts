import { createHash } from "node:crypto";
import type { MemberSourceType } from "@/lib/generated/prisma/client";
import { normalizePartnerCode } from "@/lib/codes";
import type { Tx } from "@/lib/tx";

// Rule 11. Attribution is decided once, at sign-up, and never changed afterwards.

export type AttributionInput = {
  /** Code from the link (?ref=CODE or /r/CODE, kept in a cookie). Wins over the typed code. */
  linkCode?: string | null;
  /** Invite code typed on /join. */
  typedCode?: string | null;
  /** utm_source of the visit (kept in a cookie). */
  utmSource?: string | null;
  /** Device cookie of the new member, to block self-referrals. */
  deviceId?: string | null;
  /** The new member's phone (E.164), to block re-used referrals after deletion. */
  phone: string;
};

export type Attribution = {
  sourceType: MemberSourceType;
  sourceCode: string | null;
  partnerId: string | null;
  referrerId: string | null;
};

/** Phone hash kept on deleted users ("deleted:<hash>"), so a returning person can't be referred again. */
export function deletedPhoneMarker(phone: string): string {
  return `deleted:${createHash("sha256").update(phone).digest("hex").slice(0, 32)}`;
}

export async function resolveAttribution(tx: Tx, input: AttributionInput): Promise<Attribution> {
  const raw = input.linkCode?.trim() || input.typedCode?.trim() || "";
  const code = raw ? normalizePartnerCode(raw) : "";

  if (code) {
    // 2. An approved partner's code.
    const partner = await tx.partner.findUnique({ where: { code } });
    if (partner && partner.status === "APPROVED") {
      return { sourceType: "PARTNER", sourceCode: code, partnerId: partner.id, referrerId: null };
    }
    // 3. A member's invite code — never the member's own number or device.
    const referrer = await tx.member.findUnique({
      where: { inviteCode: code },
      include: { user: true },
    });
    if (referrer && !referrer.user.deletedAt) {
      const sameNumber = referrer.user.phone === input.phone;
      const sameDevice = !!input.deviceId && referrer.deviceId === input.deviceId;
      const returning = !!(await tx.user.findUnique({
        where: { phone: deletedPhoneMarker(input.phone) },
      }));
      if (!sameNumber && !sameDevice && !returning) {
        return {
          sourceType: "MEMBER_REFERRAL",
          sourceCode: code,
          partnerId: null,
          referrerId: referrer.id,
        };
      }
    }
  }
  // 4. Loop's own content, else nothing. The typed or linked code is kept either way.
  const content = input.utmSource?.toLowerCase() === "loop";
  return {
    sourceType: content ? "CONTENT" : "NONE",
    sourceCode: code || null,
    partnerId: null,
    referrerId: null,
  };
}
