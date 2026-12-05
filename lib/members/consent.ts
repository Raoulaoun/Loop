import { AppError } from "@/lib/errors";
import { transaction } from "@/lib/tx";
import { WHATSAPP_ALERTS_WORDING } from "./join";

/**
 * Withdraw a STORE_CONTACT consent. The member leaves that store's lead list
 * from now on; past charges stand (privacy section).
 */
export async function withdrawStoreConsent(memberId: string, storeId: string, now = new Date()) {
  return transaction(async (tx) => {
    const res = await tx.consent.updateMany({
      where: { memberId, storeId, scope: "STORE_CONTACT", withdrawnAt: null },
      data: { withdrawnAt: now },
    });
    if (res.count === 0)
      throw new AppError("NOT_FOUND", "There's nothing to withdraw for this store.");
    return res.count;
  });
}

/** Turn the WHATSAPP_ALERTS consent on (new row with the wording) or off (withdraw). */
export async function setAlertsConsent(memberId: string, on: boolean, now = new Date()) {
  return transaction(async (tx) => {
    const active = await tx.consent.findFirst({
      where: { memberId, scope: "WHATSAPP_ALERTS", withdrawnAt: null },
    });
    if (on && !active)
      await tx.consent.create({
        data: {
          memberId,
          scope: "WHATSAPP_ALERTS",
          wording: WHATSAPP_ALERTS_WORDING.text,
          wordingVer: WHATSAPP_ALERTS_WORDING.ver,
          givenAt: now,
        },
      });
    if (!on && active)
      await tx.consent.updateMany({
        where: { memberId, scope: "WHATSAPP_ALERTS", withdrawnAt: null },
        data: { withdrawnAt: now },
      });
  });
}
