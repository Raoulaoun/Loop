import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { ownerPhones, refreshStoreState } from "@/lib/ledger/store-state";
import { lockStore, transaction } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";

export type StoreAdminAction = "pause" | "resume" | "suspend" | "unsuspend";

/**
 * Board M · admin pauses, resumes, suspends or reinstates a store (rule 6).
 * An ADMIN pause is only lifted here; resuming re-checks money, so a store with
 * no credit goes straight to a BALANCE pause instead of LIVE.
 */
export async function adminStoreStatus(
  storeId: string,
  action: StoreAdminAction,
  adminId: string,
  reason?: string,
  now = new Date(),
) {
  const ids = await transaction(async (tx) => {
    await lockStore(tx, storeId);
    const store = await tx.store.findUnique({ where: { id: storeId } });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    const msgs: string[] = [];
    const tell = async (template: "store_paused" | "store_resumed", text: string) => {
      for (const to of await ownerPhones(tx, storeId))
        msgs.push(await queueMessage(tx, { to, template, vars: { reason: text } }));
    };

    if (action === "pause") {
      if (store.status !== "LIVE" && store.status !== "PAUSED")
        throw new AppError("INVALID_INPUT", "Only a live store can be paused.");
      await tx.store.update({
        where: { id: storeId },
        data: { status: "PAUSED", pauseReason: "ADMIN" },
      });
      await tell(
        "store_paused",
        reason?.trim() || "Loop paused your store. Contact us on WhatsApp",
      );
    } else if (action === "resume") {
      if (store.status !== "PAUSED")
        throw new AppError("INVALID_INPUT", "This store isn't paused.");
      await tx.store.update({
        where: { id: storeId },
        data: { status: "LIVE", pauseReason: null },
      });
      // Pauses again (for balance or budget) if it can't pay, and says so.
      const more = await refreshStoreState(tx, storeId, { now });
      if (more.length) msgs.push(...more);
      else await tell("store_resumed", "Loop lifted the pause");
    } else if (action === "suspend") {
      if (store.status === "SUSPENDED") throw new AppError("INVALID_INPUT", "Already suspended.");
      await tx.store.update({
        where: { id: storeId },
        data: { status: "SUSPENDED", pauseReason: null },
      });
      await tell(
        "store_paused",
        reason?.trim() || "your store is suspended. Contact Loop on WhatsApp",
      );
    } else {
      if (store.status !== "SUSPENDED")
        throw new AppError("INVALID_INPUT", "This store isn't suspended.");
      // Back to where it was: live if it had launched, setting up otherwise.
      const next = store.liveAt ? "LIVE" : "SETTING_UP";
      await tx.store.update({ where: { id: storeId }, data: { status: next, pauseReason: null } });
      if (next === "LIVE") {
        const more = await refreshStoreState(tx, storeId, { now });
        if (more.length) msgs.push(...more);
        else await tell("store_resumed", "your store is reinstated");
      }
    }
    await audit(tx, adminId, `store.${action}`, `store:${storeId}`, {
      from: store.status,
      reason: reason ?? null,
    });
    return msgs;
  });
  await dispatch(ids);
}

/** Change a store's price per lead (applies to new leads) and internal notes. */
export async function adminUpdateStore(
  storeId: string,
  input: {
    leadPriceCents?: number;
    internalNotes?: string | null;
    monthlyCapCents?: number | null;
  },
  adminId: string,
  now = new Date(),
) {
  if (
    input.leadPriceCents !== undefined &&
    (!Number.isInteger(input.leadPriceCents) || input.leadPriceCents <= 0)
  )
    throw new AppError("AMOUNT_INVALID");
  const ids = await transaction(async (tx) => {
    await lockStore(tx, storeId);
    const before = await tx.store.findUnique({ where: { id: storeId } });
    if (!before) throw new AppError("STORE_NOT_FOUND");
    await tx.store.update({ where: { id: storeId }, data: input });
    await audit(tx, adminId, "store.update", `store:${storeId}`, {
      from: { leadPriceCents: before.leadPriceCents, monthlyCapCents: before.monthlyCapCents },
      to: {
        leadPriceCents: input.leadPriceCents,
        monthlyCapCents: input.monthlyCapCents,
        notesChanged: input.internalNotes !== undefined,
      },
    });
    // A new price or budget can change whether the store can pay (rule 6).
    return refreshStoreState(tx, storeId, { now });
  });
  await dispatch(ids);
}
