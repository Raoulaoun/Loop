import { db } from "@/lib/db";
import { normalizePartnerCode } from "@/lib/codes";

/** Who a referral code belongs to, for the "Invited by …" line on /join. Display only. */
export async function describeCode(code: string | null | undefined): Promise<string | null> {
  const c = code ? normalizePartnerCode(code) : "";
  if (!c) return null;
  const partner = await db.partner.findFirst({
    where: { code: c, status: "APPROVED" },
    select: { displayName: true },
  });
  if (partner) return partner.displayName;
  const member = await db.member.findUnique({
    where: { inviteCode: c },
    select: { user: { select: { name: true, deletedAt: true } } },
  });
  if (member && !member.user.deletedAt) return member.user.name?.split(" ")[0] ?? "a friend";
  return null;
}
