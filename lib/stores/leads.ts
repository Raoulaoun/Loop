import { db } from "@/lib/db";

/**
 * A store's lead list: only members whose STORE_CONTACT consent for this store
 * is still active, and who haven't deleted their account (privacy section).
 * Withdrawn or deleted members drop out; their past charges stand.
 */
export function storeLeads(
  storeId: string,
  opts: { take?: number; since?: Date; until?: Date } = {},
) {
  return db.lead.findMany({
    where: {
      storeId,
      ...(opts.since || opts.until ? { createdAt: { gte: opts.since, lt: opts.until } } : {}),
      member: {
        user: { deletedAt: null },
        consents: { some: { storeId, scope: "STORE_CONTACT", withdrawnAt: null } },
      },
    },
    include: {
      member: { include: { user: { select: { name: true, phone: true } } } },
      claim: { include: { perk: true } },
      dispute: true,
      ledger: { where: { type: "LEAD_CHARGE" } },
    },
    orderBy: { createdAt: "desc" },
    take: opts.take,
  });
}
export type StoreLead = Awaited<ReturnType<typeof storeLeads>>[number];

/** Short display name: "Maya K." */
export function shortName(name: string | null | undefined) {
  const [first, last] = (name ?? "Member").trim().split(/\s+/);
  return last ? `${first} ${last[0]}.` : first;
}
