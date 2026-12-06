import { audit } from "@/lib/audit";
import { isChristmasFree } from "@/lib/christmas";
import type { Tx } from "@/lib/tx";
import { queueMessage } from "@/lib/whatsapp";
import { cannotPayReason, getStoreMoney } from "./balance";

// Rule 6. A LIVE store that can't pay for one more lead is paused (BALANCE or BUDGET).
// A store paused for BALANCE or BUDGET goes live again as soon as it can pay.
// ADMIN pauses are only lifted by an admin.

const PAUSE_TEXT = {
  BALANCE: "your Loop credit has run out. Top up to go live again",
  BUDGET: "you've reached this month's budget. Raise it or wait for the 1st",
} as const;

export async function ownerPhones(tx: Tx, storeId: string): Promise<string[]> {
  const owners = await tx.storeUser.findMany({
    where: { storeId, role: "STORE_OWNER" },
    include: { user: true },
  });
  return owners.filter((o) => !o.user.deletedAt).map((o) => o.user.phone);
}

/**
 * Bring the store's status in line with its money. Call inside the transaction,
 * with the store row locked, after anything that changes its balance, budget or cap.
 * Returns ids of queued WhatsApp messages to dispatch after commit.
 */
export async function refreshStoreState(
  tx: Tx,
  storeId: string,
  opts: { resumeText?: string; now?: Date } = {},
): Promise<string[]> {
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
  if (
    store.status !== "LIVE" &&
    !(store.status === "PAUSED" && store.pauseReason !== "ADMIN" && store.pauseReason !== null)
  ) {
    return [];
  }
  const now = opts.now ?? new Date();
  const money = await getStoreMoney(tx, storeId, now);
  const reason = cannotPayReason(store, money, await isChristmasFree(tx, now));
  const messages: string[] = [];

  if (store.status === "LIVE" && reason) {
    await tx.store.update({
      where: { id: storeId },
      data: { status: "PAUSED", pauseReason: reason },
    });
    await audit(tx, null, "store.pause", `store:${storeId}`, { reason });
    for (const to of await ownerPhones(tx, storeId)) {
      messages.push(
        await queueMessage(tx, {
          to,
          template: "store_paused",
          vars: { reason: PAUSE_TEXT[reason] },
        }),
      );
    }
  } else if (store.status === "PAUSED" && !reason) {
    await tx.store.update({ where: { id: storeId }, data: { status: "LIVE", pauseReason: null } });
    await audit(tx, null, "store.resume", `store:${storeId}`, { was: store.pauseReason });
    const text =
      opts.resumeText ??
      (store.pauseReason === "BUDGET" ? "your budget has room again" : "credit was added");
    for (const to of await ownerPhones(tx, storeId)) {
      messages.push(
        await queueMessage(tx, { to, template: "store_resumed", vars: { reason: text } }),
      );
    }
  } else if (store.status === "PAUSED" && reason && reason !== store.pauseReason) {
    await tx.store.update({ where: { id: storeId }, data: { pauseReason: reason } });
  }
  return messages;
}
