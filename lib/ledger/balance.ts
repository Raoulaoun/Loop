import { beirutMonthRange } from "@/lib/time";
import type { Tx } from "@/lib/tx";

// Rule 4. Balances are always computed from ledger rows (PENDING and FINAL; VOID is ignored).

export type StoreMoney = {
  storeId: string;
  /** Credit the store can still spend, in cents (cash + bonus). */
  available: number;
  /** Part of `available` that is real money. */
  cash: number;
  /** Part of `available` that is bonus or founding credit (spent last). */
  bonus: number;
  /** Lead charges still in their 7-day window (positive number). */
  pendingCharges: number;
  /** This Beirut month's lead charges minus refunds of those charges. */
  monthSpend: number;
};

type Row = { storeId: string; available: number; cash: number; pending: number; spend: number };

/** Money figures for several stores at once (one query). */
export async function storeMoney(
  client: Pick<Tx, "$queryRaw">,
  storeIds: string[],
  now = new Date(),
): Promise<Map<string, StoreMoney>> {
  const out = new Map<string, StoreMoney>();
  if (storeIds.length === 0) return out;
  const { start, end } = beirutMonthRange(now);
  const rows = await client.$queryRaw<Row[]>`
    SELECT s.id AS "storeId",
      COALESCE((SELECT SUM(e."amountCents") FROM "LedgerEntry" e
                WHERE e."storeId" = s.id AND e.status <> 'VOID'), 0)::int AS available,
      COALESCE((SELECT SUM(e."cashCents") FROM "LedgerEntry" e
                WHERE e."storeId" = s.id AND e.status <> 'VOID'), 0)::int AS cash,
      COALESCE((SELECT SUM(-e."amountCents") FROM "LedgerEntry" e
                WHERE e."storeId" = s.id AND e.type = 'LEAD_CHARGE' AND e.status = 'PENDING'), 0)::int AS pending,
      (COALESCE((SELECT SUM(-c."amountCents") FROM "LedgerEntry" c
                 WHERE c."storeId" = s.id AND c.type = 'LEAD_CHARGE' AND c.status <> 'VOID'
                   AND c."createdAt" >= ${start} AND c."createdAt" < ${end}), 0)
       - COALESCE((SELECT SUM(r."amountCents") FROM "LedgerEntry" r
                   JOIN "LedgerEntry" c ON c."leadId" = r."leadId" AND c.type = 'LEAD_CHARGE'
                   WHERE r."storeId" = s.id AND r.type = 'REFUND' AND r.status <> 'VOID'
                     AND c."createdAt" >= ${start} AND c."createdAt" < ${end}), 0))::int AS spend
    FROM "Store" s
    WHERE s.id = ANY(${storeIds}::text[])`;
  for (const r of rows) {
    out.set(r.storeId, {
      storeId: r.storeId,
      available: r.available,
      cash: r.cash,
      bonus: r.available - r.cash,
      pendingCharges: r.pending,
      monthSpend: r.spend,
    });
  }
  return out;
}

export async function getStoreMoney(
  client: Pick<Tx, "$queryRaw">,
  storeId: string,
  now = new Date(),
): Promise<StoreMoney> {
  const map = await storeMoney(client, [storeId], now);
  return (
    map.get(storeId) ?? {
      storeId,
      available: 0,
      cash: 0,
      bonus: 0,
      pendingCharges: 0,
      monthSpend: 0,
    }
  );
}

/**
 * Can the store pay for one more lead? (Rules 1 and 3.)
 * Returns null when it can, or the reason it can't: BALANCE first, then BUDGET.
 */
export function cannotPayReason(
  store: { leadPriceCents: number; monthlyCapCents: number | null },
  money: Pick<StoreMoney, "available" | "monthSpend">,
  /** Inside the Christmas window leads are free, so balance and budget never block (lib/christmas.ts). */
  free = false,
): "BALANCE" | "BUDGET" | null {
  if (free) return null;
  if (money.available < store.leadPriceCents) return "BALANCE";
  if (
    store.monthlyCapCents !== null &&
    money.monthSpend + store.leadPriceCents > store.monthlyCapCents
  )
    return "BUDGET";
  return null;
}
