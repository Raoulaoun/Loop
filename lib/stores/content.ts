import { z } from "zod";
import { AppError } from "@/lib/errors";
import {
  Prisma,
  type PerkStatus,
  type PhotoKind,
  type ReviewKind,
  type Store,
} from "@/lib/generated/prisma/client";
import { getSetting } from "@/lib/settings";
import { transaction, type Tx } from "@/lib/tx";

// What a store edits: its page (profile), photos and perks.
// Before the store first goes live, edits apply directly and are reviewed with
// the store as a whole. After that, every change waits in the admin review queue:
// profile and perk edits are kept in `pendingJson`, new perks and photos are
// created as IN_REVIEW / WAITING until approved.

export const MAX_GALLERY = 6;

/** Has this store been approved once? (LIVE, PAUSED or SUSPENDED after going live.) */
export function isPostLaunch(store: Pick<Store, "status" | "liveAt">) {
  return store.liveAt !== null || store.status === "LIVE" || store.status === "PAUSED";
}

/** Open a review item for this ref, or reuse the one already waiting. */
export async function openReview(tx: Tx, kind: ReviewKind, refId: string) {
  const waiting = await tx.reviewItem.findFirst({ where: { kind, refId, status: "WAITING" } });
  if (waiting) return waiting;
  return tx.reviewItem.create({ data: { kind, refId } });
}

// ─── Profile ─────────────────────────────────────────────────────────────────

const handle = z
  .string()
  .trim()
  .max(60)
  .transform((s) =>
    s
      .replace(/^https?:\/\/(www\.)?(instagram|tiktok)\.com\/@?/i, "")
      .replace(/^@/, "")
      .replace(/\/.*$/, ""),
  )
  .optional();

export const profileSchema = z.object({
  about: z.string().trim().max(240, "Keep it to 240 characters.").optional(),
  area: z.string().trim().max(60).optional(),
  website: z
    .string()
    .trim()
    .max(200)
    .transform((s) => (s && !/^https?:\/\//i.test(s) ? `https://${s}` : s))
    .optional(),
  instagram: handle,
  tiktok: handle,
  whatsapp: z.string().trim().max(30).optional(),
  address: z.string().trim().max(200).optional(),
  hours: z.string().trim().max(120).optional(),
});
export type ProfileInput = z.infer<typeof profileSchema>;
const PROFILE_KEYS = [
  "about",
  "area",
  "website",
  "instagram",
  "tiktok",
  "whatsapp",
  "address",
  "hours",
] as const;

function cleanProfile(input: ProfileInput) {
  const out: Record<(typeof PROFILE_KEYS)[number], string | null> = {} as never;
  for (const k of PROFILE_KEYS) out[k] = input[k]?.trim() || null;
  return out;
}

/** Save the store page. Before launch: directly. After: to pendingJson, waiting for review. */
export async function updateProfile(storeId: string, input: ProfileInput) {
  const data = cleanProfile(profileSchema.parse(input));
  return transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId }, include: { profile: true } });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    if (!isPostLaunch(store)) {
      await tx.storeProfile.upsert({
        where: { storeId },
        create: { storeId, ...data, reviewStatus: "DRAFT" },
        update: { ...data, pendingJson: undefined },
      });
      return { review: false };
    }
    await tx.storeProfile.upsert({
      where: { storeId },
      create: { storeId, pendingJson: data, reviewStatus: "WAITING" },
      update: { pendingJson: data, reviewStatus: "WAITING" },
    });
    await openReview(tx, "PROFILE", storeId);
    return { review: true };
  });
}

/** Approve the pending profile edit (admin review). */
export async function applyPendingProfile(tx: Tx, storeId: string) {
  const profile = await tx.storeProfile.findUnique({ where: { storeId } });
  if (!profile?.pendingJson) return;
  const raw = profile.pendingJson as Record<string, unknown>;
  const data: Record<string, string | null> = {};
  for (const k of PROFILE_KEYS)
    data[k] = typeof raw[k] === "string" && raw[k] ? (raw[k] as string) : null;
  await tx.storeProfile.update({
    where: { storeId },
    data: { ...data, pendingJson: Prisma.DbNull, reviewStatus: "APPROVED" },
  });
}

// ─── Photos ──────────────────────────────────────────────────────────────────

/** Record an uploaded photo. LOGO and COVER replace the previous one once approved. */
export async function addPhoto(storeId: string, kind: PhotoKind, url: string) {
  return transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId } });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    const post = isPostLaunch(store);
    if (kind === "GALLERY") {
      const count = await tx.storePhoto.count({
        where: { storeId, kind, reviewStatus: { notIn: ["REJECTED"] } },
      });
      if (count >= MAX_GALLERY) throw new AppError("TOO_MANY_PHOTOS");
    } else if (!post) {
      // Before launch the newest logo/cover simply replaces the old one.
      await tx.storePhoto.deleteMany({ where: { storeId, kind } });
    } else {
      // After launch, a newer upload replaces any one still waiting.
      const old = await tx.storePhoto.findMany({
        where: { storeId, kind, reviewStatus: "WAITING" },
      });
      for (const p of old) {
        await tx.reviewItem.updateMany({
          where: { kind: "PHOTO", refId: p.id, status: "WAITING" },
          data: { status: "REJECTED", note: "Replaced by a newer upload" },
        });
      }
      await tx.storePhoto.updateMany({
        where: { id: { in: old.map((p) => p.id) } },
        data: { reviewStatus: "REJECTED" },
      });
    }
    const position =
      kind === "GALLERY" ? await tx.storePhoto.count({ where: { storeId, kind } }) : 0;
    const photo = await tx.storePhoto.create({
      data: { storeId, kind, url, position, reviewStatus: post ? "WAITING" : "DRAFT" },
    });
    if (post) await openReview(tx, "PHOTO", photo.id);
    return photo;
  });
}

export async function removePhoto(storeId: string, photoId: string) {
  return transaction(async (tx) => {
    const photo = await tx.storePhoto.findUnique({ where: { id: photoId } });
    if (!photo || photo.storeId !== storeId) throw new AppError("NOT_FOUND", "Photo not found.");
    await tx.reviewItem.updateMany({
      where: { kind: "PHOTO", refId: photoId, status: "WAITING" },
      data: { status: "REJECTED", note: "Removed by the store" },
    });
    await tx.storePhoto.delete({ where: { id: photoId } });
  });
}

/** Approve a photo: it shows; an older approved LOGO or COVER goes. */
export async function approvePhoto(tx: Tx, photoId: string) {
  const photo = await tx.storePhoto.update({
    where: { id: photoId },
    data: { reviewStatus: "APPROVED" },
  });
  if (photo.kind !== "GALLERY")
    await tx.storePhoto.deleteMany({
      where: { storeId: photo.storeId, kind: photo.kind, NOT: { id: photo.id } },
    });
  return photo;
}

// ─── Perks ───────────────────────────────────────────────────────────────────

export const perkSchema = z
  .object({
    type: z.enum(["PERCENT_OFF", "AMOUNT_OFF", "FREE_ITEM"], { message: "Pick a perk type." }),
    value: z.string().trim().min(1, "Add the discount or the free item.").max(60),
    title: z.string().trim().max(60).optional(),
    minSpendCents: z.number().int().positive().max(100_000_00).nullable().optional(),
    validWhere: z.enum(["ONLINE", "IN_STORE", "BOTH"], { message: "Pick where the code works." }),
    codeValidDays: z.number().int().min(1).max(365).default(30),
    endsAt: z.date().nullable().optional(),
    monthlyClaimCap: z.number().int().positive().max(100_000).nullable().optional(),
    terms: z.string().trim().max(300).optional(),
  })
  .superRefine((p, ctx) => {
    if (p.type === "PERCENT_OFF") {
      const n = Number(p.value);
      if (!Number.isInteger(n) || n < 5 || n > 90)
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Use a whole percentage between 5 and 90.",
        });
    }
    if (p.type === "AMOUNT_OFF") {
      const n = Number(p.value);
      if (!Number.isFinite(n) || n <= 0 || n > 10_000)
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Enter a dollar amount, like 10.",
        });
    }
  });
export type PerkInput = z.input<typeof perkSchema>;

function perkData(input: PerkInput) {
  const p = perkSchema.parse(input);
  return {
    type: p.type,
    value: p.type === "FREE_ITEM" ? p.value : String(Number(p.value)),
    title: p.title || null,
    minSpendCents: p.minSpendCents ?? null,
    validWhere: p.validWhere,
    codeValidDays: p.codeValidDays,
    endsAt: p.endsAt ?? null,
    monthlyClaimCap: p.monthlyClaimCap ?? null,
    terms: p.terms || null,
  };
}

const ACTIVE: PerkStatus[] = ["DRAFT", "IN_REVIEW", "LIVE"];

async function assertRoomForPerk(tx: Tx, storeId: string, exceptId?: string) {
  const max = await getSetting(tx, "maxLivePerksPerStore");
  const n = await tx.perk.count({
    where: { storeId, status: { in: ACTIVE }, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
  });
  if (n >= max)
    throw new AppError(
      "TOO_MANY_LIVE_PERKS",
      `You can have up to ${max} live perks. Pause or end one first.`,
    );
}

/** New perk: a draft before launch, otherwise straight into the review queue. */
export async function createPerk(storeId: string, input: PerkInput) {
  const data = perkData(input);
  return transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId } });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    if (store.status === "SUSPENDED")
      throw new AppError("STORE_NOT_LIVE", "This store is suspended. Contact Loop.");
    await assertRoomForPerk(tx, storeId);
    const post = isPostLaunch(store);
    const perk = await tx.perk.create({
      data: { ...data, storeId, status: post ? "IN_REVIEW" : "DRAFT" },
    });
    if (post) await openReview(tx, "PERK", perk.id);
    return perk;
  });
}

/** Edit a perk. Live (or paused) perks keep running unchanged until the edit is approved. */
export async function updatePerk(storeId: string, perkId: string, input: PerkInput) {
  const data = perkData(input);
  return transaction(async (tx) => {
    const perk = await tx.perk.findUnique({ where: { id: perkId } });
    if (!perk || perk.storeId !== storeId) throw new AppError("PERK_NOT_FOUND");
    if (perk.status === "ENDED")
      throw new AppError("PERK_NOT_AVAILABLE", "This perk has ended. Create a new one.");
    if (perk.status === "LIVE" || perk.status === "PAUSED") {
      const pending = {
        ...data,
        endsAt: data.endsAt?.toISOString() ?? null,
      } satisfies Prisma.InputJsonObject;
      await tx.perk.update({ where: { id: perkId }, data: { pendingJson: pending } });
      await openReview(tx, "PERK", perkId);
      return { review: true };
    }
    await tx.perk.update({ where: { id: perkId }, data });
    return { review: false };
  });
}

/** Approve a perk review: a new perk goes LIVE, a pending edit is applied. */
export async function approvePerk(tx: Tx, perkId: string) {
  const perk = await tx.perk.findUniqueOrThrow({ where: { id: perkId } });
  if (perk.pendingJson) {
    // Already validated when the store saved it (perkData); apply as stored.
    const raw = perk.pendingJson as ReturnType<typeof perkData> & { endsAt: string | null };
    await tx.perk.update({
      where: { id: perkId },
      data: {
        ...raw,
        endsAt: raw.endsAt ? new Date(raw.endsAt) : null,
        pendingJson: Prisma.DbNull,
      },
    });
    return;
  }
  if (perk.status === "IN_REVIEW" || perk.status === "DRAFT") {
    const max = await getSetting(tx, "maxLivePerksPerStore");
    const live = await tx.perk.count({ where: { storeId: perk.storeId, status: "LIVE" } });
    if (live >= max)
      throw new AppError("TOO_MANY_LIVE_PERKS", `This store already has ${max} live perks.`);
    await tx.perk.update({ where: { id: perkId }, data: { status: "LIVE" } });
  }
}

/** Decline a perk review: a new perk goes back to draft, a pending edit is dropped. */
export async function declinePerk(tx: Tx, perkId: string) {
  const perk = await tx.perk.findUniqueOrThrow({ where: { id: perkId } });
  if (perk.pendingJson)
    await tx.perk.update({ where: { id: perkId }, data: { pendingJson: Prisma.DbNull } });
  else if (perk.status === "IN_REVIEW")
    await tx.perk.update({ where: { id: perkId }, data: { status: "DRAFT" } });
}

/** Store pauses, resumes or ends a perk. */
export async function setPerkState(
  storeId: string,
  perkId: string,
  action: "pause" | "resume" | "end" | "submit" | "delete",
) {
  return transaction(async (tx) => {
    const perk = await tx.perk.findUnique({ where: { id: perkId }, include: { store: true } });
    if (!perk || perk.storeId !== storeId) throw new AppError("PERK_NOT_FOUND");
    if (action === "pause" && perk.status === "LIVE")
      return tx.perk.update({ where: { id: perkId }, data: { status: "PAUSED" } });
    if (action === "resume" && perk.status === "PAUSED") {
      const max = await getSetting(tx, "maxLivePerksPerStore");
      const live = await tx.perk.count({ where: { storeId, status: "LIVE" } });
      if (live >= max)
        throw new AppError(
          "TOO_MANY_LIVE_PERKS",
          `You can have up to ${max} live perks. Pause one first.`,
        );
      return tx.perk.update({ where: { id: perkId }, data: { status: "LIVE" } });
    }
    if (action === "end" && perk.status !== "ENDED") {
      await tx.reviewItem.updateMany({
        where: { kind: "PERK", refId: perkId, status: "WAITING" },
        data: { status: "REJECTED", note: "Ended by the store" },
      });
      return tx.perk.update({
        where: { id: perkId },
        data: { status: "ENDED", pendingJson: Prisma.DbNull },
      });
    }
    // A declined new perk (back in DRAFT after launch) can be sent again.
    if (action === "submit" && perk.status === "DRAFT" && isPostLaunch(perk.store)) {
      await assertRoomForPerk(tx, storeId, perkId);
      await tx.perk.update({ where: { id: perkId }, data: { status: "IN_REVIEW" } });
      await openReview(tx, "PERK", perkId);
      return;
    }
    // Drafts never claimed can be deleted.
    if (action === "delete" && perk.status === "DRAFT") {
      const claims = await tx.claim.count({ where: { perkId } });
      if (claims === 0) return tx.perk.delete({ where: { id: perkId } });
    }
    throw new AppError("INVALID_INPUT", "That change isn't possible for this perk right now.");
  });
}
