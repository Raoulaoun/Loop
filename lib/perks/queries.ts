import { db } from "@/lib/db";
import { beirutMonthRange } from "@/lib/time";
import { visiblePerks } from "./visibility";

const storeInclude = {
  category: true,
  profile: true,
  photos: { where: { reviewStatus: "APPROVED" as const }, orderBy: { position: "asc" as const } },
};

/**
 * Visible perks (rule 1) with their stores, newest first, optionally in one category.
 * `demo`: demo viewers see only demo stores, everyone else only real ones (lib/demo.ts).
 */
export async function listVisiblePerks(
  opts: { categoryId?: string; take?: number; demo?: boolean } = {},
) {
  const perks = await db.perk.findMany({
    where: {
      status: "LIVE",
      store: {
        status: "LIVE",
        demo: opts.demo ?? false,
        ...(opts.categoryId ? { categoryId: opts.categoryId } : {}),
      },
    },
    include: { store: { include: storeInclude } },
    orderBy: { createdAt: "desc" },
  });
  const visible = await visiblePerks(db, perks);
  return opts.take ? visible.slice(0, opts.take) : visible;
}

export type PerkWithStore = Awaited<ReturnType<typeof listVisiblePerks>>[number];

/** Categories that have at least one visible perk. */
export async function categoriesWithPerks(demo = false) {
  const perks = await listVisiblePerks({ demo });
  const map = new Map<string, string>();
  for (const p of perks) map.set(p.store.category.id, p.store.category.name);
  return [...map].map(([id, name]) => ({ id, name }));
}

/** Count of perks that went live this week (for the "X new this week" chip). */
export function newThisWeek(perks: { createdAt: Date }[], now = new Date()) {
  return perks.filter((p) => now.getTime() - p.createdAt.getTime() < 7 * 86_400_000).length;
}

/** Public store page: approved content only, with which perks are claimable now. */
export async function getPublicStore(slug: string, demo = false) {
  const store = await db.store.findUnique({
    where: { slug },
    include: {
      ...storeInclude,
      perks: {
        where: { status: { in: ["LIVE", "PAUSED"] } },
        orderBy: { createdAt: "asc" },
        include: { store: true },
      },
    },
  });
  if (!store || !["LIVE", "PAUSED"].includes(store.status) || store.demo !== demo) return null;
  const visible = new Set((await visiblePerks(db, store.perks)).map((p) => p.id));
  const { start } = beirutMonthRange();
  const savedHere = await db.claim.count({ where: { storeId: store.id, status: "USED" } });
  return { store, visible, savedHere, monthStart: start };
}
