import { slugify, normalizePartnerCode } from "@/lib/codes";
import { AppError } from "@/lib/errors";
import type { SellType } from "@/lib/generated/prisma/client";
import { transaction } from "@/lib/tx";

export const SELL_TYPES: { value: SellType; label: string }[] = [
  { value: "ONLINE", label: "Online store" },
  { value: "SOCIAL", label: "Instagram or WhatsApp" },
  { value: "PHYSICAL", label: "Physical shop" },
];

/** "https://x.com", "x.com", "@handle", "instagram.com/handle" → website or instagram. */
export function splitLink(link: string | undefined): { website?: string; instagram?: string } {
  const s = link?.trim();
  if (!s) return {};
  const ig = s.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([\w.]+)/i);
  if (ig) return { instagram: ig[1] };
  if (s.startsWith("@")) return { instagram: s.slice(1) };
  return { website: /^https?:\/\//i.test(s) ? s : `https://${s}` };
}

/**
 * Create a store for a verified user (store sign-up, step 1). The user becomes
 * its owner. The introducer code is kept as typed and linked when it matches an
 * approved store introducer.
 */
export async function createStore(
  userId: string,
  input: {
    storeName: string;
    ownerName: string;
    email?: string;
    categoryId: string;
    link?: string;
    sellType: SellType;
    introducerCode?: string;
  },
) {
  const name = input.storeName.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name)
    throw new AppError("INVALID_INPUT", undefined, {
      fields: { storeName: "Add your store's name." },
    });

  return transaction(async (tx) => {
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
    if (!user.verifiedAt) throw new AppError("NOT_SIGNED_IN");
    const category = await tx.category.findUnique({ where: { id: input.categoryId } });
    if (!category)
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { categoryId: "Pick a category." },
      });

    let slug = slugify(name);
    for (let i = 2; await tx.store.findUnique({ where: { slug } }); i++)
      slug = `${slugify(name)}-${i}`;

    const code = input.introducerCode ? normalizePartnerCode(input.introducerCode) : "";
    const introducer = code ? await tx.partner.findUnique({ where: { code } }) : null;
    const introducerId =
      introducer && introducer.status === "APPROVED" && introducer.type === "STORE_INTRODUCER"
        ? introducer.id
        : null;

    await tx.user.update({
      where: { id: userId },
      data: {
        name: user.name ?? (input.ownerName.trim() || null),
        email: user.email ?? (input.email?.trim() || null),
        roles: user.roles.includes("STORE_OWNER") ? user.roles : [...user.roles, "STORE_OWNER"],
      },
    });
    return tx.store.create({
      data: {
        slug,
        name,
        categoryId: category.id,
        sellType: input.sellType,
        leadPriceCents: category.leadPriceCents,
        invoiceEmail: input.email?.trim() || null,
        introducerId,
        introducerCode: code || null,
        users: { create: { userId, role: "STORE_OWNER" } },
        profile: { create: { ...splitLink(input.link), whatsapp: user.phone } },
      },
    });
  });
}
