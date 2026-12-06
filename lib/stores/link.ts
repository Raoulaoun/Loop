import { db } from "@/lib/db";

// A store's own sign-up link (/join?shop=<slug>). Members who join through it are
// recorded on Member.storeId. Those who keep "Let <Shop> contact me" ticked are the
// store's clients: it sees their name and number, and their leads there are always
// free (lib/ledger/charge.ts). Elsewhere they are ordinary members: other stores pay
// for their leads as usual and this store earns nothing from them.

export const shopLink = (slug: string) => `${process.env.APP_URL ?? ""}/join?shop=${slug}`;

/** Members who joined through the store's link and still let it contact them, newest first. */
export async function linkSignups(storeId: string) {
  const where = { storeId, user: { deletedAt: null } };
  const [clients, total] = await Promise.all([
    db.member.findMany({
      where: {
        ...where,
        consents: { some: { storeId, scope: "STORE_CONTACT", withdrawnAt: null } },
      },
      include: { user: { select: { name: true, phone: true } } },
      orderBy: { joinedAt: "desc" },
    }),
    db.member.count({ where }),
  ]);
  return { clients, total };
}
