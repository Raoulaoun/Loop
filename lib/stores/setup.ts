import { AppError } from "@/lib/errors";
import type { ReceiptChannel } from "@/lib/generated/prisma/client";
import { transaction, type Tx } from "@/lib/tx";
import { openReview } from "./content";
import { receiptsInput } from "./signup";

// Board B · Get your store live: five steps, then submit for review.

export type SetupStep = { key: string; title: string; done: boolean; href: string; hint: string };

export async function setupSteps(client: Pick<Tx, "store">, storeId: string): Promise<SetupStep[]> {
  const store = await client.store.findUniqueOrThrow({
    where: { id: storeId },
    include: {
      profile: true,
      photos: { where: { reviewStatus: { not: "REJECTED" } } },
      perks: { where: { status: { in: ["DRAFT", "IN_REVIEW", "LIVE", "PAUSED"] } } },
    },
  });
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
      hint: "A discount or a free item for Loop members.",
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

/** Save business details (setup step 5). */
export async function updateBusiness(
  storeId: string,
  input: { receiptsBy: ReceiptChannel; invoiceEmail?: string; registrationNo?: string },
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
  });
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
    await openReview(tx, "STORE", storeId);
    await tx.auditLog.create({
      data: { actorId: userId, action: "store.submit", target: `store:${storeId}` },
    });
  });
}
