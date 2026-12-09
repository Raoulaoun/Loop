import { audit } from "@/lib/audit";
import { AppError } from "@/lib/errors";
import { getChristmasWindow, inChristmasCohort, phaseOf } from "@/lib/christmas";
import { addFoundingCredit } from "@/lib/ledger/credit";
import { ownerPhones, refreshStoreState } from "@/lib/ledger/store-state";
import { perkTitle } from "@/lib/perks/format";
import { getSetting } from "@/lib/settings";
import { applyPendingProfile, approvePerk, approvePhoto, declinePerk } from "@/lib/stores/content";
import { transaction, type Tx } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";
import { Prisma } from "@/lib/generated/prisma/client";

// Board H · Review queue. Each item is approved, sent back for changes, or rejected;
// the store owner hears the result on WhatsApp (store_review_result).

export type Decision = "approve" | "changes" | "reject";

const RESULT_TEXT: Record<Decision, string> = {
  approve: "approved",
  changes: "sent back for changes",
  reject: "not approved",
};

/** The store an item belongs to and how to name it in the message. */
async function describe(
  tx: Tx,
  kind: string,
  refId: string,
): Promise<{ storeId: string; item: string }> {
  if (kind === "STORE" || kind === "PROFILE") {
    const s = await tx.store.findUnique({ where: { id: refId } });
    if (!s) throw new AppError("REVIEW_NOT_FOUND");
    return { storeId: s.id, item: kind === "STORE" ? `store ${s.name}` : "store page edit" };
  }
  if (kind === "PERK") {
    const p = await tx.perk.findUnique({ where: { id: refId } });
    if (!p) throw new AppError("REVIEW_NOT_FOUND");
    return { storeId: p.storeId, item: `perk "${perkTitle(p)}"` };
  }
  const ph = await tx.storePhoto.findUnique({ where: { id: refId } });
  if (!ph) throw new AppError("REVIEW_NOT_FOUND");
  return {
    storeId: ph.storeId,
    item: ph.kind === "GALLERY" ? "photo" : ph.kind === "LOGO" ? "logo" : "cover photo",
  };
}

/**
 * Decide one review item. For a STORE approval, `foundingCredit` adds the
 * founding credit (Settings: leads × the store's lead price) in the same step.
 */
export async function decideReview(
  itemId: string,
  decision: Decision,
  adminId: string,
  opts: { note?: string; foundingCredit?: boolean } = {},
  now = new Date(),
) {
  const note = opts.note?.trim() || null;
  if (decision !== "approve" && !note)
    throw new AppError("NOTE_REQUIRED", "Tell the store what to change.");
  const messageIds = await transaction(async (tx) => {
    const item = await tx.reviewItem.findUnique({ where: { id: itemId } });
    if (!item) throw new AppError("REVIEW_NOT_FOUND");
    if (item.status !== "WAITING") throw new AppError("REVIEW_DONE");
    const { storeId, item: label } = await describe(tx, item.kind, item.refId);
    const ids: string[] = [];

    if (item.kind === "STORE")
      ids.push(...(await decideStore(tx, storeId, decision, adminId, !!opts.foundingCredit, now)));
    else if (item.kind === "PERK") {
      if (decision === "approve") await approvePerk(tx, item.refId);
      else await declinePerk(tx, item.refId);
    } else if (item.kind === "PROFILE") {
      if (decision === "approve") await applyPendingProfile(tx, storeId);
      else
        await tx.storeProfile.update({
          where: { storeId },
          data: {
            pendingJson: Prisma.DbNull,
            reviewStatus: decision === "changes" ? "CHANGES_ASKED" : "REJECTED",
          },
        });
    } else if (item.kind === "PHOTO") {
      if (decision === "approve") await approvePhoto(tx, item.refId);
      else
        await tx.storePhoto.update({
          where: { id: item.refId },
          data: { reviewStatus: decision === "changes" ? "CHANGES_ASKED" : "REJECTED" },
        });
    }

    await tx.reviewItem.update({
      where: { id: itemId },
      data: {
        status:
          decision === "approve"
            ? "APPROVED"
            : decision === "changes"
              ? "CHANGES_ASKED"
              : "REJECTED",
        note,
        decidedById: adminId,
        decidedAt: now,
      },
    });
    await audit(tx, adminId, `review.${decision}`, `review:${itemId}`, {
      kind: item.kind,
      refId: item.refId,
      note,
    });
    // A store going live hears where its page is (and to add credit if its perks wait for it).
    let text = note ?? "";
    if (item.kind === "STORE" && decision === "approve" && !text) {
      const s = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
      const page = `${process.env.APP_URL ?? ""}/s/${s.slug}`;
      text =
        s.status === "LIVE"
          ? `Your store page is live at ${page}`
          : `Your store page is live at ${page}, add credit on the Balance page so members can claim your perk`;
    }
    for (const to of await ownerPhones(tx, storeId))
      ids.push(
        await queueMessage(tx, {
          to,
          template: "store_review_result",
          vars: { item: label, result: RESULT_TEXT[decision], note: text },
        }),
      );
    return ids;
  });
  await dispatch(messageIds);
}

async function decideStore(
  tx: Tx,
  storeId: string,
  decision: Decision,
  adminId: string,
  founding: boolean,
  now: Date,
) {
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId } });
  if (store.status !== "IN_REVIEW")
    throw new AppError("REVIEW_DONE", "This store isn't waiting for review.");
  if (decision === "changes") {
    await tx.store.update({ where: { id: storeId }, data: { status: "SETTING_UP" } });
    await tx.perk.updateMany({
      where: { storeId, status: "IN_REVIEW" },
      data: { status: "DRAFT" },
    });
    await tx.storeProfile.updateMany({
      where: { storeId },
      data: { reviewStatus: "CHANGES_ASKED" },
    });
    await tx.storePhoto.updateMany({
      where: { storeId, reviewStatus: "WAITING" },
      data: { reviewStatus: "DRAFT" },
    });
    return [];
  }
  if (decision === "reject") {
    await tx.store.update({
      where: { id: storeId },
      data: { status: "SUSPENDED", pauseReason: null },
    });
    await tx.perk.updateMany({
      where: { storeId, status: "IN_REVIEW" },
      data: { status: "DRAFT" },
    });
    await tx.storeProfile.updateMany({ where: { storeId }, data: { reviewStatus: "REJECTED" } });
    return [];
  }
  // Approve: page, photos and perks go live together.
  await tx.store.update({
    where: { id: storeId },
    data: { status: "LIVE", pauseReason: null, liveAt: store.liveAt ?? now },
  });
  await tx.storeProfile.updateMany({ where: { storeId }, data: { reviewStatus: "APPROVED" } });
  const photos = await tx.storePhoto.findMany({
    where: { storeId, reviewStatus: { in: ["WAITING", "DRAFT"] } },
    orderBy: { id: "asc" },
  });
  for (const ph of photos) await approvePhoto(tx, ph.id);
  const max = await getSetting(tx, "maxLivePerksPerStore");
  const perks = await tx.perk.findMany({
    where: { storeId, status: "IN_REVIEW" },
    orderBy: { createdAt: "asc" },
  });
  for (const p of perks.slice(0, max))
    await tx.perk.update({ where: { id: p.id }, data: { status: "LIVE" } });
  for (const p of perks.slice(max))
    await tx.perk.update({ where: { id: p.id }, data: { status: "DRAFT" } });
  // Any perk or photo items opened before launch are covered by this decision.
  await tx.reviewItem.updateMany({
    where: {
      status: "WAITING",
      OR: [
        { kind: "PERK", refId: { in: perks.map((p) => p.id) } },
        { kind: "PHOTO", refId: { in: photos.map((p) => p.id) } },
      ],
    },
    data: {
      status: "APPROVED",
      decidedById: adminId,
      decidedAt: now,
      note: "Approved with the store",
    },
  });
  if (founding) {
    // Christmas offer: founding credit only starts after the free window, and never for
    // stores that got a lead in it. Until then it is remembered and granted by a job.
    const w = await getChristmasWindow(tx);
    if (phaseOf(w, now) !== "after") {
      await tx.store.update({ where: { id: storeId }, data: { foundingPending: true } });
      return refreshStoreState(tx, storeId, { now });
    }
    if (await inChristmasCohort(tx, storeId)) return refreshStoreState(tx, storeId, { now });
    const leads = await getSetting(tx, "foundingCreditLeads");
    if (leads > 0)
      return addFoundingCredit(tx, storeId, leads * store.leadPriceCents, adminId, undefined, now);
  }
  return refreshStoreState(tx, storeId, { now });
}
