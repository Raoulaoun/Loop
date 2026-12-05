import { db } from "@/lib/db";

/** Public counters for the landing and store pages. */
export async function publicStats() {
  const [members, stores] = await Promise.all([
    db.member.count({ where: { user: { deletedAt: null } } }),
    db.store.count({ where: { status: "LIVE" } }),
  ]);
  return { members, stores };
}
