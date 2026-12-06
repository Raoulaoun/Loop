import { audit } from "@/lib/audit";
import { newTopupReference } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import { usd } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { addMonths } from "@/lib/time";
import { lockStore, type Tx } from "@/lib/tx";
import { queueMessage } from "@/lib/whatsapp";
import { getStoreMoney } from "./balance";
import { ownerPhones, refreshStoreState } from "./store-state";
import { getChristmasWindow, inChristmasCohort, phaseOf } from "@/lib/christmas";

// Rule 9 (top-ups, founding credit, adjustments) and rule 10 (credit expiry).

export const PAYMENT_METHODS = {
  WHISH: "Whish Money",
  OMT: "OMT",
  BANK: "Bank transfer",
  CASH: "Cash pick-up",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHODS;

async function freshReference(tx: Tx, storeName: string): Promise<string> {
  for (let i = 0; i < 30; i++) {
    const ref = newTopupReference(storeName);
    if (!(await tx.topupRequest.findUnique({ where: { reference: ref } }))) return ref;
  }
  throw new Error("No free top-up reference");
}

/** Store reports a payment for one of the packs. */
export async function requestTopup(
  tx: Tx,
  storeId: string,
  payCents: number,
  method: PaymentMethod,
  now = new Date(),
  reference?: string,
) {
  const packs = await getSetting(tx, "topupPacks");
  const pack = packs.find((p) => p.payCents === payCents);
  if (!pack || !(method in PAYMENT_METHODS)) throw new AppError("PACK_INVALID");
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
  return tx.topupRequest.create({
    data: {
      storeId,
      reference: await keepOrFreshReference(tx, store.name, reference),
      packPayCents: pack.payCents,
      packCreditCents: pack.creditCents,
      method,
      createdAt: now,
    },
  });
}

/**
 * The reference shown on the balance page before paying, if it still has this
 * store's initials and is free; otherwise a new one.
 */
async function keepOrFreshReference(tx: Tx, storeName: string, wanted?: string) {
  const prefix = newTopupReference(storeName).slice(0, 5);
  if (wanted && wanted.startsWith(prefix) && /^ST-[A-Z]{2}\d{4}$/.test(wanted)) {
    if (!(await tx.topupRequest.findUnique({ where: { reference: wanted } }))) return wanted;
  }
  return freshReference(tx, storeName);
}

/** A reference the store can quote before reporting (shown on the balance page). */
export async function previewReference(tx: Tx, storeName: string) {
  return freshReference(tx, storeName);
}

async function writeTopupLines(
  tx: Tx,
  t: {
    id: string;
    storeId: string;
    reference: string;
    method: string;
    packPayCents: number;
    packCreditCents: number;
  },
  adminId: string,
  now: Date,
) {
  await tx.ledgerEntry.create({
    data: {
      storeId: t.storeId,
      type: "TOPUP",
      amountCents: t.packPayCents,
      cashCents: t.packPayCents,
      status: "FINAL",
      topupId: t.id,
      note: `${PAYMENT_METHODS[t.method as PaymentMethod] ?? t.method} · ${t.reference}`,
      finalAt: now,
      createdById: adminId,
      createdAt: now,
    },
  });
  const bonus = t.packCreditCents - t.packPayCents;
  if (bonus > 0) {
    await tx.ledgerEntry.create({
      data: {
        storeId: t.storeId,
        type: "BONUS",
        amountCents: bonus,
        cashCents: 0,
        status: "FINAL",
        topupId: t.id,
        note: `${usd(t.packPayCents, { compact: true })} pack bonus`,
        finalAt: now,
        createdById: adminId,
        createdAt: now,
      },
    });
  }
}

async function topupMessages(tx: Tx, storeId: string, payCents: number, creditCents: number) {
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
  const ids: string[] = [];
  for (const to of await ownerPhones(tx, storeId)) {
    ids.push(
      await queueMessage(tx, {
        to,
        template: "topup_confirmed",
        vars: {
          paid: (payCents / 100).toFixed(2),
          credit: (creditCents / 100).toFixed(2),
          store: store.name,
        },
      }),
    );
  }
  return ids;
}

/** Admin confirms a reported payment: TOPUP (+ BONUS) lines, then lift a BALANCE pause. */
export async function confirmTopup(
  tx: Tx,
  topupId: string,
  adminId: string,
  now = new Date(),
): Promise<string[]> {
  const t = await tx.topupRequest.findUnique({ where: { id: topupId } });
  if (!t) throw new AppError("TOPUP_NOT_PENDING");
  await lockStore(tx, t.storeId);
  const updated = await tx.topupRequest.updateMany({
    where: { id: topupId, status: "REPORTED" },
    data: { status: "CONFIRMED", confirmedById: adminId, confirmedAt: now },
  });
  if (updated.count === 0) throw new AppError("TOPUP_NOT_PENDING");
  await writeTopupLines(tx, t, adminId, now);
  await audit(tx, adminId, "topup.confirm", `topup:${t.id}`, {
    reference: t.reference,
    paid: t.packPayCents,
    credit: t.packCreditCents,
  });
  const ids = await topupMessages(tx, t.storeId, t.packPayCents, t.packCreditCents);
  ids.push(
    ...(await refreshStoreState(tx, t.storeId, { now, resumeText: "your top-up was confirmed" })),
  );
  return ids;
}

export async function markTopupNotReceived(
  tx: Tx,
  topupId: string,
  adminId: string,
  now = new Date(),
) {
  const updated = await tx.topupRequest.updateMany({
    where: { id: topupId, status: "REPORTED" },
    data: { status: "NOT_RECEIVED", confirmedById: adminId, confirmedAt: now },
  });
  if (updated.count === 0) throw new AppError("TOPUP_NOT_PENDING");
  await audit(tx, adminId, "topup.not_received", `topup:${topupId}`);
}

/** Admin records a payment the store didn't report (cash pick-up etc.). */
export async function recordManualTopup(
  tx: Tx,
  input: { storeId: string; payCents: number; creditCents: number; method: PaymentMethod },
  adminId: string,
  now = new Date(),
): Promise<string[]> {
  if (input.payCents <= 0 || input.creditCents < input.payCents)
    throw new AppError("AMOUNT_INVALID");
  await lockStore(tx, input.storeId);
  const store = await tx.store.findUniqueOrThrow({ where: { id: input.storeId } });
  const t = await tx.topupRequest.create({
    data: {
      storeId: input.storeId,
      reference: await freshReference(tx, store.name),
      packPayCents: input.payCents,
      packCreditCents: input.creditCents,
      method: input.method,
      status: "CONFIRMED",
      confirmedById: adminId,
      confirmedAt: now,
      createdAt: now,
    },
  });
  await writeTopupLines(tx, t, adminId, now);
  await audit(tx, adminId, "topup.manual", `topup:${t.id}`, {
    reference: t.reference,
    paid: t.packPayCents,
    credit: t.packCreditCents,
  });
  const ids = await topupMessages(tx, t.storeId, t.packPayCents, t.packCreditCents);
  ids.push(
    ...(await refreshStoreState(tx, t.storeId, { now, resumeText: "your top-up was confirmed" })),
  );
  return ids;
}

/** Founding credit: a FOUNDING line (no cash). */
export async function addFoundingCredit(
  tx: Tx,
  storeId: string,
  cents: number,
  adminId: string | null, // null when the christmas job grants it after the window
  note?: string,
  now = new Date(),
) {
  if (cents <= 0) throw new AppError("AMOUNT_INVALID");
  // Christmas offer: no founding credit inside the window, nor ever for the Christmas cohort.
  if (phaseOf(await getChristmasWindow(tx), now) === "during")
    throw new AppError("INVALID_INPUT", "Founding credit starts after the Christmas offer ends.");
  if (await inChristmasCohort(tx, storeId))
    throw new AppError(
      "INVALID_INPUT",
      "This store got free Christmas leads, so it has no founding credit.",
    );
  await lockStore(tx, storeId);
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
  const leads = Math.floor(cents / store.leadPriceCents);
  await tx.ledgerEntry.create({
    data: {
      storeId,
      type: "FOUNDING",
      amountCents: cents,
      cashCents: 0,
      status: "FINAL",
      note: note?.trim() || `Founding credit · ${leads} leads`,
      finalAt: now,
      createdById: adminId,
      createdAt: now,
    },
  });
  await audit(tx, adminId, "ledger.founding", `store:${storeId}`, { cents });
  return refreshStoreState(tx, storeId, { now, resumeText: "founding credit was added" });
}

/**
 * Manual correction. Positive: adds credit (cash only if `isCash`).
 * Negative: removes bonus credit first, then cash; never more than the store has.
 */
export async function addAdjustment(
  tx: Tx,
  input: { storeId: string; cents: number; note: string; isCash?: boolean },
  adminId: string,
  now = new Date(),
) {
  if (!Number.isInteger(input.cents) || input.cents === 0) throw new AppError("AMOUNT_INVALID");
  if (!input.note.trim()) throw new AppError("NOTE_REQUIRED");
  await lockStore(tx, input.storeId);
  let cashCents = 0;
  if (input.cents > 0) {
    cashCents = input.isCash ? input.cents : 0;
  } else {
    const money = await getStoreMoney(tx, input.storeId, now);
    const take = -input.cents;
    if (take > money.available)
      throw new AppError("AMOUNT_INVALID", "That's more than the store's balance.");
    const fromBonus = Math.min(take, Math.max(0, money.bonus));
    cashCents = -(take - fromBonus);
  }
  await tx.ledgerEntry.create({
    data: {
      storeId: input.storeId,
      type: "ADJUSTMENT",
      amountCents: input.cents,
      cashCents,
      status: "FINAL",
      note: input.note.trim(),
      finalAt: now,
      createdById: adminId,
      createdAt: now,
    },
  });
  await audit(tx, adminId, "ledger.adjust", `store:${input.storeId}`, {
    cents: input.cents,
    cashCents,
    note: input.note,
  });
  return refreshStoreState(tx, input.storeId, { now });
}

/**
 * Rule 10: credit expires 12 months after the line that added it, oldest first.
 * Cash and bonus are tracked as two pools (cash is spent first, rule 3); within
 * each pool, spending uses the oldest credit first. Whatever is left of a credit
 * line older than the limit is written off in one negative ADJUSTMENT.
 * Safe to run twice: the write-off counts as spending, so nothing is left to expire.
 */
export async function expireCredit(
  tx: Tx,
  storeId: string,
  now = new Date(),
): Promise<{ expiredCents: number; messageIds: string[] }> {
  const months = await getSetting(tx, "creditExpiryMonths");
  await lockStore(tx, storeId);
  const money = await getStoreMoney(tx, storeId, now);
  const credits = await tx.ledgerEntry.findMany({
    where: {
      storeId,
      status: { not: "VOID" },
      amountCents: { gt: 0 },
      type: { in: ["TOPUP", "BONUS", "FOUNDING", "ADJUSTMENT"] },
    },
    orderBy: { createdAt: "asc" },
  });

  const expiredIn = (
    pool: typeof credits,
    available: number,
    amountOf: (e: (typeof credits)[number]) => number,
  ) => {
    const total = pool.reduce((s, e) => s + amountOf(e), 0);
    let consumed = Math.max(0, total - Math.max(0, available));
    let expired = 0;
    for (const e of pool) {
      const amount = amountOf(e);
      const used = Math.min(amount, consumed);
      consumed -= used;
      if (addMonths(e.createdAt, months) <= now) expired += amount - used;
    }
    return expired;
  };

  const cashPool = credits.filter((e) => e.cashCents > 0);
  const bonusPool = credits.filter((e) => e.amountCents - e.cashCents > 0);
  const cashExpired = expiredIn(cashPool, money.cash, (e) => e.cashCents);
  const bonusExpired = expiredIn(bonusPool, money.bonus, (e) => e.amountCents - e.cashCents);
  const total = cashExpired + bonusExpired;
  if (total <= 0) return { expiredCents: 0, messageIds: [] };

  await tx.ledgerEntry.create({
    data: {
      storeId,
      type: "ADJUSTMENT",
      amountCents: -total,
      cashCents: -cashExpired,
      status: "FINAL",
      note: `Credit expired (added more than ${months} months ago)`,
      finalAt: now,
      createdAt: now,
    },
  });
  await audit(tx, null, "ledger.expire", `store:${storeId}`, { cashExpired, bonusExpired });
  return { expiredCents: total, messageIds: await refreshStoreState(tx, storeId, { now }) };
}
