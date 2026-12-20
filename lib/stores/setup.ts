import { AppError } from "@/lib/errors";
import type { Prisma, ReceiptChannel, SellType } from "@/lib/generated/prisma/client";
import { transaction, type Tx } from "@/lib/tx";
import { openReview } from "./content";
import { PERK_EXPLAINER, receiptsInput } from "./signup";

// Board B · Get your store live: the checklist, then submit for review.

export type SetupStep = { key: string; title: string; done: boolean; href: string; hint: string };

/** What the checklist needs to load for a store. */
export const SETUP_INCLUDE = {
  profile: true,
  photos: { where: { reviewStatus: { not: "REJECTED" } } },
  perks: { where: { status: { in: ["DRAFT", "IN_REVIEW", "LIVE", "PAUSED"] } } },
} satisfies Prisma.StoreInclude;
type SetupStore = Prisma.StoreGetPayload<{ include: typeof SETUP_INCLUDE }>;

export async function setupSteps(client: Pick<Tx, "store">, storeId: string): Promise<SetupStep[]> {
  const store = await client.store.findUniqueOrThrow({
    where: { id: storeId },
    include: SETUP_INCLUDE,
  });
  return stepsFor(store);
}

/** The checklist for a store loaded with SETUP_INCLUDE. */
export function stepsFor(store: SetupStore): SetupStep[] {
  const p = store.profile;
  return [
    {
      key: "account",
      title: "Create your account",
      done: true,
      href: "/store/setup",
      hint: "Done when you signed up.",
    },
    {
      key: "page",
      title: "Write your store page",
      done: !!p?.about && !!(p.area || p.address || p.website || p.instagram),
      href: "/store/page",
      hint: "A short description and where to find you.",
    },
    {
      key: "sell",
      title: "Say how customers buy from you",
      done: !!store.sellType,
      href: "/store/setup#how",
      hint: "Online, on Instagram or WhatsApp, or in your shop. Tells members how to use their code.",
    },
    {
      key: "photos",
      title: "Add your logo",
      done: store.photos.some((ph) => ph.kind === "LOGO"),
      href: "/store/page#photos",
      hint: "Square, at least 400 × 400. A cover photo helps too.",
    },
    {
      key: "perk",
      title: "Create your first perk",
      done: store.perks.length > 0,
      href: "/store/perks",
      hint: PERK_EXPLAINER,
    },
    {
      key: "business",
      title: "Add your business details",
      done: store.receiptsBy === "WHATSAPP" || !!store.invoiceEmail,
      href: "/store/setup#business",
      hint: "Choose WhatsApp or email for your top-up receipts.",
    },
  ];
}

/** How customers buy (online, Instagram/WhatsApp or a shop): drives "how to use your code". */
export async function setSellType(storeId: string, sellType: SellType) {
  return transaction(async (tx) => {
    await tx.store.update({ where: { id: storeId }, data: { sellType } });
  });
}

/** Save business details. */
export async function updateBusiness(
  storeId: string,
  input: {
    receiptsBy: ReceiptChannel;
    invoiceEmail?: string;
    registrationNo?: string;
    ownerName?: string;
  },
  userId?: string,
) {
  const receipts = receiptsInput(input.receiptsBy, input.invoiceEmail, "invoiceEmail");
  return transaction(async (tx) => {
    await tx.store.update({
      where: { id: storeId },
      data: {
        ...receipts,
        registrationNo: input.registrationNo?.trim() || null,
      },
    });
    const name = input.ownerName?.trim().replace(/\s+/g, " ");
    if (userId && name) await tx.user.update({ where: { id: userId }, data: { name } });
  });
}

/**
 * Move a SETTING_UP store with a complete checklist into review: page, photos and perks go to
 * the admin queue together. Returns the STORE review item. Callers check the status and steps.
 */
export async function submitStoreTx(tx: Tx, storeId: string) {
  await tx.store.update({ where: { id: storeId }, data: { status: "IN_REVIEW" } });
  await tx.perk.updateMany({
    where: { storeId, status: "DRAFT" },
    data: { status: "IN_REVIEW" },
  });
  await tx.storeProfile.update({ where: { storeId }, data: { reviewStatus: "WAITING" } });
  await tx.storePhoto.updateMany({
    where: { storeId, reviewStatus: "DRAFT" },
    data: { reviewStatus: "WAITING" },
  });
  return openReview(tx, "STORE", storeId);
}

/** Submit the whole store for review: page, photos and perks go to the admin queue together. */
export async function submitStore(storeId: string, userId: string) {
  return transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId } });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    if (store.status !== "SETTING_UP")
      throw new AppError("INVALID_INPUT", "This store has already been submitted.");
    const steps = await setupSteps(tx, storeId);
    if (steps.some((s) => !s.done)) throw new AppError("SETUP_INCOMPLETE");
    await submitStoreTx(tx, storeId);
    await tx.auditLog.create({
      data: { actorId: userId, action: "store.submit", target: `store:${storeId}` },
    });
  });
}
