import { freshCode, newInviteCode, newMemberNo } from "@/lib/codes";
import { pickSrc } from "@/lib/members/source";
import { AppError } from "@/lib/errors";
import { resolveAttribution, type AttributionInput } from "@/lib/attribution";
import { transaction } from "@/lib/tx";

/**
 * The line under "Get in and explore perks" on /join: continuing is the agreement, so
 * there's no box to tick (v1 was a ticked box: "I agree that Loop keeps my details to
 * send me perks, news and surveys.").
 */
export const LOOP_GENERAL_WORDING = {
  text: "We'll send a code to your WhatsApp. By continuing you agree to our Privacy policy and Terms.",
  ver: "loop-general-v2",
};
/**
 * On a shop's own sign-up link (/join?shop=<slug>), added to the agreement line under the
 * button (v1 was a pre-ticked box: "Let <store> contact me. By joining here, you agree to
 * hear from <store>. You can opt out any time.").
 */
export const SHOP_LINK_WORDING = {
  text: (store: string) =>
    `Joining from ${store}'s link also lets ${store} contact you. You can opt out any time.`,
  ver: "shop-link-v2",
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
  input: {
    userId: string;
    name: string;
    alerts: boolean;
    consent: boolean;
    /** Joined through a store's own link: that store is recorded on the member. */
    shopSlug?: string | null;
    /** The "Let <Shop> contact me" box on that link, pre-ticked; the member may untick it. */
    shopContact?: boolean;
    /** Last Loop campaign link clicked (/go/<slug>, lib/links), recorded on the member. */
    campaignSlug?: string | null;
    /** ?src= tag from the join link (lib/members/source.ts); "unknown" when missing. */
    src?: string | null;
  } & Omit<AttributionInput, "phone">,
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
    // A store's own link: recorded on the member (storeId). A partner or friend's code still
    // decides the source; the store earns no commission, it just gets its client (free leads).
    const shop = input.shopSlug
      ? await tx.store.findUnique({ where: { slug: input.shopSlug } })
      : null;
    const fromShop =
      shop && shop.demo === user.demo && ["LIVE", "PAUSED"].includes(shop.status) ? shop : null;
    if (fromShop && attribution.sourceType === "NONE") {
      attribution.sourceType = "STORE_INVITE";
      attribution.sourceCode = fromShop.slug;
    }
    const campaign = input.campaignSlug
      ? await tx.campaign.findUnique({ where: { slug: input.campaignSlug } })
      : null;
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
        storeId: fromShop?.id ?? null,
        campaignId: campaign?.id ?? null,
        src: pickSrc(input.src),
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
            ...(fromShop && input.shopContact
              ? [
                  {
                    scope: "STORE_CONTACT" as const,
                    storeId: fromShop.id,
                    wording: SHOP_LINK_WORDING.text(fromShop.name),
                    wordingVer: SHOP_LINK_WORDING.ver,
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
