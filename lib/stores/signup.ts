import { slugify, normalizePartnerCode } from "@/lib/codes";
import { pickSrc, UNKNOWN_SRC } from "@/lib/members/source";
import { AppError, ERROR_MESSAGES } from "@/lib/errors";
import type { ReceiptChannel, SellType } from "@/lib/generated/prisma/client";
import { db } from "@/lib/db";
import { normalizePhone } from "@/lib/phone";
import { transaction, type Tx } from "@/lib/tx";

export const SELL_TYPES: { value: SellType; label: string }[] = [
  { value: "ONLINE", label: "Online store" },
  { value: "SOCIAL", label: "Instagram or WhatsApp" },
  { value: "PHYSICAL", label: "Physical shop" },
];

export const RECEIPT_OPTIONS: { value: ReceiptChannel; label: string }[] = [
  { value: "WHATSAPP", label: "WhatsApp" },
  { value: "EMAIL", label: "Email" },
];

/** Where receipts go: WhatsApp by default; email needs an address. */
export function receiptsInput(
  receiptsBy: ReceiptChannel | undefined,
  email: string | undefined,
  field = "email",
) {
  const invoiceEmail = email?.trim() || null;
  if (receiptsBy === "EMAIL" && !invoiceEmail)
    throw new AppError("INVALID_INPUT", undefined, {
      fields: { [field]: "Add the email for your receipts, or pick WhatsApp." },
    });
  return { receiptsBy: receiptsBy ?? "WHATSAPP", invoiceEmail };
}

/** "https://x.com", "x.com", "@handle", "instagram.com/handle" → website or instagram. */
export function splitLink(link: string | undefined): { website?: string; instagram?: string } {
  const s = link?.trim();
  if (!s) return {};
  const ig = s.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([\w.]+)/i);
  if (ig) return { instagram: ig[1] };
  if (s.startsWith("@")) return { instagram: s.slice(1) };
  return { website: /^https?:\/\//i.test(s) ? s : `https://${s}` };
}

export const PERK_EXPLAINER =
  "A perk is a deal only Loop members get, like 10% off your first order.";

/** Unverified sign-ups per IP and hour (the same limit as WhatsApp codes). */
const MAX_SIGNUPS_PER_IP_PER_HOUR = 10;

/** A slug from the name that no other store has ("chic-lux", then "chic-lux-2"…). */
export async function freeSlug(tx: Tx, name: string, exceptId?: string) {
  const base = slugify(name) || "store";
  let slug = base;
  for (let i = 2; ; i++) {
    const taken = await tx.store.findUnique({ where: { slug } });
    if (!taken || taken.id === exceptId) return slug;
    slug = `${base}-${i}`;
  }
}

/**
 * Store sign-up, step 1 (/store/signup): save the store right away as UNVERIFIED with the
 * name, category, WhatsApp number, link and the time the partner terms were accepted. No
 * owner is linked until the number is confirmed (verifyStoreSignup), so typing someone
 * else's number never puts a store in their panel. The same number signing up again, or
 * "Change number" on the code screen (`replaceId`), updates the same record.
 */
export async function startStoreSignup(
  input: {
    storeName: string;
    categoryId: string;
    phone: string;
    link?: string;
    introducerCode?: string | null;
    replaceId?: string | null;
    ip?: string | null;
    /** ?src= tag (lib/members/source.ts); "unknown" when there was none. */
    src?: string | null;
  },
  now = new Date(),
) {
  const name = input.storeName.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!name)
    throw new AppError("INVALID_INPUT", undefined, {
      fields: { storeName: "Add your store's name." },
    });
  const phone = normalizePhone(input.phone);
  if (!phone)
    throw new AppError("PHONE_INVALID", undefined, {
      fields: { phone: ERROR_MESSAGES.PHONE_INVALID },
    });

  return transaction(async (tx) => {
    const category = await tx.category.findUnique({ where: { id: input.categoryId } });
    if (!category)
      throw new AppError("INVALID_INPUT", undefined, {
        fields: { categoryId: "Pick a category." },
      });
    const code = input.introducerCode ? normalizePartnerCode(input.introducerCode) : "";
    const introducer = code ? await tx.partner.findUnique({ where: { code } }) : null;
    const introducerId =
      introducer && introducer.status === "APPROVED" && introducer.type === "STORE_INTRODUCER"
        ? introducer.id
        : null;

    const existing =
      (input.replaceId
        ? await tx.store.findFirst({ where: { id: input.replaceId, status: "UNVERIFIED" } })
        : null) ??
      (await tx.store.findFirst({
        where: { signupPhone: phone, status: "UNVERIFIED" },
        orderBy: { createdAt: "desc" },
      }));
    // A store an agent made from the store's DM (lib/agents/stores.ts), waiting for its owner:
    // signing up with that number keeps what the agent entered and only records the terms.
    if (existing && (await tx.agentIntake.findUnique({ where: { storeId: existing.id } })))
      return tx.store.update({ where: { id: existing.id }, data: { termsAcceptedAt: now } });
    // Loop already set this number's store up for them (lib/agents/stores.ts): sign in instead.
    if (
      !existing &&
      (await tx.store.findFirst({
        where: { signupPhone: phone, intake: { isNot: null }, status: { not: "UNVERIFIED" } },
      }))
    )
      throw new AppError("INVALID_INPUT", undefined, {
        fields: {
          phone:
            "Loop already set up your store for this number. Sign in with it to open your panel.",
        },
      });
    const data = {
      name,
      categoryId: category.id,
      leadPriceCents: category.leadPriceCents,
      signupPhone: phone,
      termsAcceptedAt: now,
      introducerId,
      introducerCode: code || null,
    };
    const profile = { ...splitLink(input.link), whatsapp: phone };
    const src = pickSrc(input.src);
    if (existing) {
      return tx.store.update({
        where: { id: existing.id },
        data: {
          ...data,
          // Keep the first source seen unless this attempt brought one.
          ...(src !== UNKNOWN_SRC ? { src } : {}),
          slug: await freeSlug(tx, name, existing.id),
          profile: {
            upsert: {
              create: profile,
              update: {
                website: profile.website ?? null,
                instagram: profile.instagram ?? null,
                whatsapp: phone,
              },
            },
          },
        },
      });
    }
    if (input.ip) {
      const hourAgo = new Date(now.getTime() - 3_600_000);
      const recent = await tx.phoneVerification.count({
        where: { ip: input.ip, createdAt: { gt: hourAgo } },
      });
      if (recent >= MAX_SIGNUPS_PER_IP_PER_HOUR) throw new AppError("RATE_LIMITED");
    }
    return tx.store.create({
      data: {
        ...data,
        slug: await freeSlug(tx, name),
        status: "UNVERIFIED",
        src,
        createdAt: now,
        profile: { create: profile },
      },
    });
  });
}

/**
 * Store sign-up, step 2: the code for the store's number was confirmed by `userId`. The store
 * moves to SETTING_UP, the user becomes its owner and the panel opens. Safe to repeat.
 */
export async function verifyStoreSignup(storeId: string, userId: string, now = new Date()) {
  return transaction(async (tx) => {
    const [store, user] = await Promise.all([
      tx.store.findUnique({ where: { id: storeId }, include: { users: true } }),
      tx.user.findUniqueOrThrow({ where: { id: userId } }),
    ]);
    if (!store) throw new AppError("STORE_NOT_FOUND");
    if (store.users.some((u) => u.userId === userId)) return store;
    if (store.status !== "UNVERIFIED" || !user.verifiedAt || user.phone !== store.signupPhone)
      throw new AppError("FORBIDDEN");
    await tx.user.update({
      where: { id: userId },
      data: {
        name: user.name ?? store.name,
        roles: user.roles.includes("STORE_OWNER") ? user.roles : [...user.roles, "STORE_OWNER"],
      },
    });
    return tx.store.update({
      where: { id: storeId },
      data: {
        status: "SETTING_UP",
        verifiedAt: now,
        users: { create: { userId, role: "STORE_OWNER" } },
      },
    });
  });
}

export type SignupStatus = "unverified" | "verified" | "live";

/** Admin sign-ups list: unverified, verified (setting up, in review or suspended) or live (live or paused). */
export function signupStatus(status: string): SignupStatus {
  if (status === "UNVERIFIED") return "unverified";
  if (status === "LIVE" || status === "PAUSED") return "live";
  return "verified";
}

export const SIGNUP_STATUS_WHERE = {
  unverified: { status: "UNVERIFIED" as const },
  verified: { status: { in: ["SETTING_UP" as const, "IN_REVIEW" as const, "SUSPENDED" as const] } },
  live: { status: { in: ["LIVE" as const, "PAUSED" as const] } },
};

/** Admin · Store sign-ups: every store from sign-up on, newest first, optionally by status. */
export async function listSignups(status?: SignupStatus) {
  const stores = await db.store.findMany({
    where: { demo: false, ...(status ? SIGNUP_STATUS_WHERE[status] : {}) },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      signupPhone: true,
      createdAt: true,
      verifiedAt: true,
      liveAt: true,
      src: true,
      intake: { select: { agent: true, dmSource: true } },
      agentReviews: { select: { result: true }, orderBy: { createdAt: "desc" }, take: 1 },
      category: { select: { name: true } },
      photos: { where: { kind: "LOGO", reviewStatus: { not: "REJECTED" } }, select: { id: true } },
      users: {
        where: { role: "STORE_OWNER" },
        select: { user: { select: { phone: true } } },
        take: 1,
      },
    },
    orderBy: { createdAt: "desc" },
  });
  return stores.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    storeStatus: s.status,
    status: signupStatus(s.status),
    phone: s.signupPhone ?? s.users[0]?.user.phone ?? null,
    category: s.category.name,
    hasLogo: s.photos.length > 0,
    createdAt: s.createdAt,
    verifiedAt: s.verifiedAt,
    liveAt: s.liveAt,
    src: s.src,
    agent: s.intake ? { name: s.intake.agent, dmSource: s.intake.dmSource } : null,
    agentReview: (s.agentReviews[0]?.result ?? null) as "qualified" | "not_qualified" | null,
  }));
}
