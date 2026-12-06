import type { Perk, Store } from "@/lib/generated/prisma/client";
import { isChristmasFree } from "@/lib/christmas";
import { cannotPayReason, storeMoney } from "@/lib/ledger";
import { beirutMonthRange } from "@/lib/time";
import type { Tx } from "@/lib/tx";

// Rule 1. A perk is shown and claimable only when all are true:
// perk LIVE; store LIVE; endsAt not passed; the perk's monthly claim cap not reached;
// the store can pay for one more lead (balance and monthly cap).

type Client = Pick<Tx, "$queryRaw" | "claim" | "setting">;

export function perkIsOpen(
  perk: Pick<Perk, "status" | "endsAt" | "monthlyClaimCap">,
  store: Pick<Store, "status" | "leadPriceCents" | "monthlyCapCents">,
  stats: { claimsThisMonth: number; available: number; monthSpend: number; free?: boolean },
  now = new Date(),
): boolean {
  if (perk.status !== "LIVE" || store.status !== "LIVE") return false;
  if (perk.endsAt && perk.endsAt <= now) return false;
  if (perk.monthlyClaimCap !== null && stats.claimsThisMonth >= perk.monthlyClaimCap) return false;
  return cannotPayReason(store, stats, stats.free) === null;
}

/** Filter perks (with their stores) down to the visible ones, in a few queries. */
export async function visiblePerks<P extends Perk & { store: Store }>(
  client: Client,
  perks: P[],
  now = new Date(),
): Promise<P[]> {
  const candidates = perks.filter(
    (p) => p.status === "LIVE" && p.store.status === "LIVE" && !(p.endsAt && p.endsAt <= now),
  );
  if (candidates.length === 0) return [];
  const money = await storeMoney(client, [...new Set(candidates.map((p) => p.storeId))], now);
  const free = await isChristmasFree(client, now);
  const { start, end } = beirutMonthRange(now);
  const capped = candidates.filter((p) => p.monthlyClaimCap !== null).map((p) => p.id);
  const counts = new Map<string, number>();
  if (capped.length) {
    const rows = await client.claim.groupBy({
      by: ["perkId"],
      where: { perkId: { in: capped }, createdAt: { gte: start, lt: end } },
      _count: { _all: true },
    });
    for (const r of rows) counts.set(r.perkId, r._count._all);
  }
  return candidates.filter((p) => {
    const m = money.get(p.storeId);
    return perkIsOpen(
      p,
      p.store,
      {
        claimsThisMonth: counts.get(p.id) ?? 0,
        available: m?.available ?? 0,
        monthSpend: m?.monthSpend ?? 0,
        free,
      },
      now,
    );
  });
}

export async function isPerkVisible(
  client: Client & Pick<Tx, "perk">,
  perkId: string,
  now = new Date(),
): Promise<boolean> {
  const perk = await client.perk.findUnique({ where: { id: perkId }, include: { store: true } });
  if (!perk) return false;
  return (await visiblePerks(client, [perk], now)).length === 1;
}
