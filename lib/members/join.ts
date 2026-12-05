import { freshCode, newInviteCode, newMemberNo } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import { resolveAttribution, type AttributionInput } from "@/lib/attribution";
import { transaction } from "@/lib/tx";

export const LOOP_GENERAL_WORDING = {
  text: "I agree that Loop keeps my details to send me perks, news and surveys.",
  ver: "loop-general-v1",
};
export const WHATSAPP_ALERTS_WORDING = {
  text: "Send me new perks on WhatsApp.",
  ver: "whatsapp-alerts-v1",
};

/**
 * Make a verified user a member: name, MEMBER role, member number, invite code,
 * attribution (rule 11) and consents with their exact wording. Returns the
 * existing member unchanged if there already is one.
 */
export async function joinLoop(
  input: { userId: string; name: string; alerts: boolean; consent: boolean } & Omit<
    AttributionInput,
    "phone"
  >,
  now = new Date(),
) {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw new AppError("NAME_REQUIRED");
  if (!input.consent) throw new AppError("CONSENT_REQUIRED");

  return transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({
      where: { id: input.userId },
      include: { member: true },
    });
    if (!user.verifiedAt) throw new AppError("NOT_SIGNED_IN");
    if (user.member) return user.member;

    const attribution = await resolveAttribution(tx, { ...input, phone: user.phone });
    const memberNo = await freshCode(
      newMemberNo,
      async (c) => !!(await tx.member.findUnique({ where: { memberNo: c } })),
    );
    const inviteCode = await freshCode(
      () => newInviteCode(name),
      async (c) =>
        !!(await tx.member.findUnique({ where: { inviteCode: c } })) ||
        !!(await tx.partner.findUnique({ where: { code: c } })),
    );
    await tx.user.update({
      where: { id: user.id },
      data: {
        name: user.name ?? name,
        roles: user.roles.includes("MEMBER") ? user.roles : [...user.roles, "MEMBER"],
      },
    });
    return tx.member.create({
      data: {
        userId: user.id,
        memberNo,
        inviteCode,
        deviceId: input.deviceId ?? null,
        ...attribution,
        joinedAt: now,
        consents: {
          create: [
            {
              scope: "LOOP_GENERAL",
              wording: LOOP_GENERAL_WORDING.text,
              wordingVer: LOOP_GENERAL_WORDING.ver,
              givenAt: now,
            },
            ...(input.alerts
              ? [
                  {
                    scope: "WHATSAPP_ALERTS" as const,
                    wording: WHATSAPP_ALERTS_WORDING.text,
                    wordingVer: WHATSAPP_ALERTS_WORDING.ver,
                    givenAt: now,
                  },
                ]
              : []),
          ],
        },
      },
    });
  });
}
