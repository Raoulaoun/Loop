import { newClaimCode, freshCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import { chargeLead, type ChargeResult } from "@/lib/ledger";
import { perkTitle } from "@/lib/perks/format";
import { isPerkVisible } from "@/lib/perks/visibility";
import { addDays, formatDate } from "@/lib/time";
import { lockStore, transaction } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";

export const CLAIMS_PER_HOUR = 20;

export const STORE_CONTACT_WORDING = {
  text: (store: string) => `Let ${store} contact me`,
  ver: "store-contact-v1",
};

/**
 * Rule 2: claim a perk. Returns the claim (new or existing) and what happened to the lead.
 * Runs in one transaction with the store row locked, so concurrent claims are charged one at a time.
 */
export async function claimPerk(
  memberId: string,
  perkId: string,
  optIn: boolean,
  now = new Date(),
) {
  const result = await transaction(async (tx) => {
    // 1. Member verified, not blocked or deleted.
    const member = await tx.member.findUnique({ where: { id: memberId }, include: { user: true } });
    if (!member || !member.user.verifiedAt || member.user.blockedAt || member.user.deletedAt)
      throw new AppError("NOT_A_MEMBER");

    const perk = await tx.perk.findUnique({ where: { id: perkId }, include: { store: true } });
    if (!perk) throw new AppError("PERK_NOT_FOUND");
    // Demo accounts claim only at demo stores, real members only at real ones (lib/demo.ts).
    if (perk.store.demo !== member.user.demo) throw new AppError("PERK_NOT_AVAILABLE");
    await lockStore(tx, perk.storeId);

    // 2. One claim per member and perk: return the existing code.
    const existing = await tx.claim.findUnique({
      where: { memberId_perkId: { memberId, perkId } },
    });
    if (existing)
      return { claim: existing, created: false as const, charge: null, messageIds: [] as string[] };

    // Rate limit (security basics): at most 20 new claims per member per hour.
    const recent = await tx.claim.count({
      where: { memberId, createdAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) } },
    });
    if (recent >= CLAIMS_PER_HOUR)
      throw new AppError("RATE_LIMITED", "Too many claims in a short time. Try again in an hour.");

    // 1 (cont.). The perk must be visible (rule 1), checked under the lock.
    if (!(await isPerkVisible(tx, perkId, now))) throw new AppError("PERK_NOT_AVAILABLE");

    // 3–4. Code and claim.
    const code = await freshCode(
      newClaimCode,
      async (c) => !!(await tx.claim.findUnique({ where: { code: c } })),
    );
    const claim = await tx.claim.create({
      data: {
        code,
        memberId,
        perkId,
        storeId: perk.storeId,
        optedIn: optIn,
        expiresAt: addDays(now, perk.codeValidDays),
        createdAt: now,
      },
    });

    // 5. Opt-in: store consent with its exact wording, then charge the lead (rule 3).
    const messageIds: string[] = [];
    let charge: ChargeResult | null = null;
    if (optIn) {
      const active = await tx.consent.findFirst({
        where: { memberId, scope: "STORE_CONTACT", storeId: perk.storeId, withdrawnAt: null },
      });
      if (!active) {
        await tx.consent.create({
          data: {
            memberId,
            scope: "STORE_CONTACT",
            storeId: perk.storeId,
            wording: STORE_CONTACT_WORDING.text(perk.store.name),
            wordingVer: STORE_CONTACT_WORDING.ver,
            givenAt: now,
          },
        });
      }
      charge = await chargeLead(tx, claim, now);
      messageIds.push(...charge.messageIds);
    }

    // 6. First claim ever activates the member (partners count them from here).
    if (!member.activatedAt)
      await tx.member.update({ where: { id: memberId }, data: { activatedAt: now } });

    // 7. Send the code on WhatsApp.
    messageIds.push(
      await queueMessage(tx, {
        to: member.user.phone,
        template: "claim_code",
        vars: {
          store: perk.store.name,
          code,
          perk: perkTitle(perk),
          date: formatDate(claim.expiresAt, now),
        },
      }),
    );
    return { claim, created: true as const, charge, messageIds };
  });
  await dispatch(result.messageIds);
  return result;
}
