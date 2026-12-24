import { z } from "zod";
import { audit } from "@/lib/audit";
import { normalizePartnerCode, slugify } from "@/lib/codes";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma, type StoreStatus } from "@/lib/generated/prisma/client";
import { pickSrc } from "@/lib/members/source";
import { normalizePhone } from "@/lib/phone";
import { decideReview } from "@/lib/review";
import { getSetting } from "@/lib/settings";
import { MAX_GALLERY, perkSchema, profileSchema } from "@/lib/stores/content";
import { SETUP_INCLUDE, stepsFor, submitStoreTx } from "@/lib/stores/setup";
import { freeSlug, splitLink } from "@/lib/stores/signup";
import { lockStore, transaction, type Tx } from "@/lib/tx";
import type { AgentKey } from "./auth";
import type { ImageInput } from "./images";

// Agent store onboarding (/api/agent/stores). A store that sent its pack by DM is created as a
// draft (UNVERIFIED, no owner) with its page, photos and perk. It is never live from here:
//  · the owner signs in with the store's WhatsApp number and the code links them (claimAgentStores);
//  · or Raoul confirms the number himself when he publishes it in admin (publishAgentStore).
// Agents can also check pending stores against the qualification list and record the result
// (recordAgentReview). A "qualified" review never publishes: publishing is Raoul's.

const app = () => (process.env.APP_URL ?? "").replace(/\/$/, "");
const absolute = (url: string) => (url.startsWith("/") ? `${app()}${url}` : url);

// ─── Create ──────────────────────────────────────────────────────────────────

const image = z
  .object({
    url: z.string().trim().max(2000).optional(),
    data_base64: z.string().max(7_500_000).optional(),
  })
  .strict()
  .refine((i) => !!i.url !== !!i.data_base64, "Send url or data_base64, one of them.");

export const agentStoreSchema = z
  .object({
    store_name: z.string().trim().min(1, "Add the store's name.").max(60),
    category: z.string().trim().min(1, "Add the category (name or id).").max(80),
    whatsapp: z.string().trim().min(6, "Add the WhatsApp number for leads.").max(30),
    instagram: z.string().trim().max(100).optional(),
    website: z.string().trim().max(200).optional(),
    about: z.string().trim().max(240).optional(),
    area: z.string().trim().max(60).optional(),
    sell_type: z.enum(["ONLINE", "SOCIAL", "PHYSICAL"]).optional(),
    order_note: z.string().trim().max(300).optional(),
    offer_text: z.string().trim().min(1, "Add the offer as the store wrote it.").max(500),
    perk: z
      .object({
        type: z.enum(["PERCENT_OFF", "AMOUNT_OFF", "FREE_ITEM"]),
        value: z.string().trim().max(60),
        title: z.string().trim().max(60).optional(),
        min_spend_usd: z.number().positive().max(100_000).optional(),
        valid_where: z.enum(["ONLINE", "IN_STORE", "BOTH"]),
        terms: z.string().trim().max(300).optional(),
      })
      .strict()
      .optional(),
    logo: image.optional(),
    photos: z.array(image).max(MAX_GALLERY).optional(),
    consent_to_list: z.boolean({ message: "Say whether the store agreed to be listed." }),
    consent_given_at: z.iso.datetime({ offset: true }).or(z.iso.date()),
    dm_source: z.string().trim().min(1, "Say where the pack came from.").max(200),
    introducer_code: z.string().trim().max(20).optional(),
    src: z.string().trim().max(100).optional(),
  })
  .strict();
export type AgentStoreInput = z.infer<typeof agentStoreSchema>;

/** Fields an agent might send to publish; refused with a clear message instead of ignored. */
export const PUBLISH_FIELDS = ["status", "live", "publish", "published", "liveAt", "live_at"];

const igHandle = (s?: string) =>
  s
    ? (profileSchema.shape.instagram.parse(s) ?? "").toLowerCase().replace(/[^a-z0-9._]/g, "") ||
      null
    : null;

export type DuplicateMatch = { storeId: string; on: "name" | "slug" | "instagram" | "whatsapp" };

/** An existing (non-demo) store with the same name, slug, Instagram handle or WhatsApp number. */
export async function findDuplicateStore(
  client: Pick<Tx, "store" | "storeProfile">,
  input: { name: string; instagram: string | null; phone: string },
): Promise<DuplicateMatch | null> {
  const name = input.name.trim().replace(/\s+/g, " ");
  const byName = await client.store.findFirst({
    where: { demo: false, name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });
  if (byName) return { storeId: byName.id, on: "name" };
  const bySlug = await client.store.findFirst({
    where: { demo: false, slug: slugify(name) },
    select: { id: true },
  });
  if (bySlug) return { storeId: bySlug.id, on: "slug" };
  if (input.instagram) {
    const ig = await client.storeProfile.findFirst({
      where: {
        store: { demo: false },
        instagram: { equals: input.instagram, mode: "insensitive" },
      },
      select: { storeId: true },
    });
    if (ig) return { storeId: ig.storeId, on: "instagram" };
  }
  const byPhone = await client.store.findFirst({
    where: {
      demo: false,
      OR: [{ signupPhone: input.phone }, { profile: { whatsapp: input.phone } }],
    },
    select: { id: true },
  });
  if (byPhone) return { storeId: byPhone.id, on: "whatsapp" };
  return null;
}

/** Check the pack before anything is uploaded. Throws INVALID_INPUT / CONSENT_MISSING. */
export function checkAgentStore(input: AgentStoreInput) {
  if (!input.consent_to_list) throw new AppError("CONSENT_MISSING");
  const consentAt = new Date(input.consent_given_at);
  if (Number.isNaN(consentAt.getTime()) || consentAt.getTime() > Date.now() + 86_400_000)
    throw new AppError("INVALID_INPUT", "Check the fields.", {
      fields: { consent_given_at: "Give the date the store agreed, not in the future." },
    });
  const phone = normalizePhone(input.whatsapp);
  if (!phone)
    throw new AppError("INVALID_INPUT", "Check the fields.", {
      fields: { whatsapp: "That WhatsApp number doesn't look right." },
    });
  let perk: z.output<typeof perkSchema> | null = null;
  if (input.perk) {
    const p = perkSchema.safeParse({
      type: input.perk.type,
      value: input.perk.value,
      title: input.perk.title,
      minSpendCents: input.perk.min_spend_usd ? Math.round(input.perk.min_spend_usd * 100) : null,
      validWhere: input.perk.valid_where,
      terms: input.perk.terms,
    });
    if (!p.success)
      throw new AppError("INVALID_INPUT", "Check the fields.", {
        fields: { [`perk.${p.error.issues[0].path.join(".")}`]: p.error.issues[0].message },
      });
    perk = p.data;
  }
  const link = input.website ? splitLink(input.website) : {};
  return {
    phone,
    consentAt,
    perk,
    instagram: igHandle(input.instagram) ?? link.instagram?.toLowerCase() ?? null,
    website: link.website ?? null,
  };
}

/**
 * Create the store from the agent's pack, or return the store that already matches. `upload`
 * saves the images (called only when a store is really created, after the duplicate check).
 */
export async function agentCreateStore(
  input: AgentStoreInput,
  agent: AgentKey,
  upload: (img: ImageInput, kind: "logo" | "photo", i: number) => Promise<string>,
  now = new Date(),
): Promise<{ storeId: string; created: boolean; matchedOn?: DuplicateMatch["on"] }> {
  const checked = checkAgentStore(input);
  const name = input.store_name.trim().replace(/\s+/g, " ");
  const dupe = await findDuplicateStore(db, {
    name,
    instagram: checked.instagram,
    phone: checked.phone,
  });
  if (dupe) return { storeId: dupe.storeId, created: false, matchedOn: dupe.on };
  const category = await db.category.findFirst({
    where: {
      OR: [{ id: input.category }, { name: { equals: input.category, mode: "insensitive" } }],
    },
  });
  if (!category)
    throw new AppError("INVALID_INPUT", "Check the fields.", {
      fields: { category: "Unknown category. GET /api/agent/stores/criteria lists them." },
    });

  const logo = input.logo ? await upload(input.logo, "logo", 0) : null;
  const photos: string[] = [];
  for (const [i, p] of (input.photos ?? []).entries()) photos.push(await upload(p, "photo", i));

  return transaction(async (tx) => {
    // Re-check inside the transaction: two calls at once still make one store.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agent-store-create'))`;
    const again = await findDuplicateStore(tx, {
      name,
      instagram: checked.instagram,
      phone: checked.phone,
    });
    if (again) return { storeId: again.storeId, created: false, matchedOn: again.on };
    const code = input.introducer_code ? normalizePartnerCode(input.introducer_code) : "";
    const introducer = code ? await tx.partner.findUnique({ where: { code } }) : null;
    const store = await tx.store.create({
      data: {
        name,
        slug: await freeSlug(tx, name),
        categoryId: category.id,
        leadPriceCents: category.leadPriceCents,
        status: "UNVERIFIED",
        signupPhone: checked.phone,
        sellType: input.sell_type ?? null,
        introducerId:
          introducer?.status === "APPROVED" && introducer.type === "STORE_INTRODUCER"
            ? introducer.id
            : null,
        introducerCode: code || null,
        src: pickSrc(input.src),
        createdAt: now,
        profile: {
          create: {
            about: input.about || null,
            area: input.area || null,
            website: checked.website,
            instagram: checked.instagram,
            whatsapp: checked.phone,
          },
        },
        intake: {
          create: {
            apiKeyId: agent.id,
            agent: agent.name,
            dmSource: input.dm_source,
            offerText: input.offer_text,
            orderNote: input.order_note || null,
            consentAt: checked.consentAt,
            createdAt: now,
          },
        },
      },
    });
    if (logo)
      await tx.storePhoto.create({
        data: { storeId: store.id, kind: "LOGO", url: logo, reviewStatus: "DRAFT" },
      });
    for (const [position, url] of photos.entries())
      await tx.storePhoto.create({
        data: { storeId: store.id, kind: "GALLERY", url, position, reviewStatus: "DRAFT" },
      });
    if (checked.perk) {
      const p = checked.perk;
      await tx.perk.create({
        data: {
          storeId: store.id,
          status: "DRAFT",
          type: p.type,
          value: p.type === "FREE_ITEM" ? p.value : String(Number(p.value)),
          title: p.title || null,
          minSpendCents: p.minSpendCents ?? null,
          validWhere: p.validWhere,
          codeValidDays: p.codeValidDays,
          terms: p.terms || null,
        },
      });
    }
    const placed = await onboardForOwner(tx, store.id, now);
    await audit(tx, null, "agent.store.create", `store:${store.id}`, {
      agent: agent.name,
      apiKeyId: agent.id,
      dmSource: input.dm_source,
      status: placed,
    });
    return { storeId: store.id, created: true };
  });
}

/**
 * Loop sets the store up on the owner's behalf: the account for the store's WhatsApp number is
 * made (or the existing one used) and linked as owner, so the owner signs in at /signin with that
 * number whenever they like. A complete store goes straight into the review queue (IN_REVIEW);
 * one missing a step waits in SETTING_UP for the owner or the team to finish it. Never live.
 */
export async function onboardForOwner(tx: Tx, storeId: string, now = new Date()) {
  const store = await tx.store.findUniqueOrThrow({
    where: { id: storeId },
    include: { ...SETUP_INCLUDE, users: { where: { role: "STORE_OWNER" } } },
  });
  if (!store.signupPhone) throw new AppError("INVALID_INPUT", "This store has no WhatsApp number.");
  if (store.users.length === 0) {
    const existing = await tx.user.findUnique({ where: { phone: store.signupPhone } });
    const user =
      existing ??
      (await tx.user.create({
        data: { phone: store.signupPhone, roles: ["STORE_OWNER"], name: store.name },
      }));
    if (!user.roles.includes("STORE_OWNER"))
      await tx.user.update({
        where: { id: user.id },
        data: { roles: [...user.roles, "STORE_OWNER"] },
      });
    await tx.storeUser.create({ data: { storeId, userId: user.id, role: "STORE_OWNER" } });
  }
  const complete = stepsFor(store).every((s) => s.done || s.key === "account");
  if (store.status === "UNVERIFIED" || store.status === "SETTING_UP") {
    await tx.store.update({
      where: { id: storeId },
      data: {
        status: "SETTING_UP",
        verifiedAt: store.verifiedAt ?? now,
        ownerConfirmedBy: store.ownerConfirmedBy ?? "team",
      },
    });
    if (complete) {
      await submitStoreTx(tx, storeId);
      return "in_review" as const;
    }
    return "setting_up" as const;
  }
  return store.status.toLowerCase();
}

/** Agent stores saved as drafts before accounts were made for them: set them up the same way. */
export async function adoptAgentDrafts(now = new Date()) {
  const drafts = await db.store.findMany({
    where: { status: "UNVERIFIED", intake: { isNot: null } },
    select: { id: true },
  });
  for (const d of drafts)
    await transaction(async (tx) => {
      const placed = await onboardForOwner(tx, d.id, now);
      await audit(tx, null, "agent.store.adopt", `store:${d.id}`, { status: placed });
    });
  return drafts.length;
}

// ─── Read (agents) ───────────────────────────────────────────────────────────

/** Not live yet: agent drafts, and stores from /store/signup that confirmed their number. */
export const PENDING_WHERE: Prisma.StoreWhereInput = {
  demo: false,
  OR: [
    { intake: { isNot: null }, status: { in: ["UNVERIFIED", "SETTING_UP", "IN_REVIEW"] } },
    { intake: { is: null }, status: { in: ["SETTING_UP", "IN_REVIEW"] } },
  ],
};

const AGENT_VIEW = {
  ...SETUP_INCLUDE,
  category: { select: { name: true } },
  intake: true,
  users: { where: { role: "STORE_OWNER" as const }, select: { userId: true } },
  agentReviews: { orderBy: { createdAt: "desc" as const }, take: 1 },
} satisfies Prisma.StoreInclude;
type AgentViewStore = Prisma.StoreGetPayload<{ include: typeof AGENT_VIEW }>;

/** Where a store stands, in the words admin and agents use. */
export function reviewStage(s: {
  status: StoreStatus;
  intake: unknown;
  agentReviews: { result: string }[];
}): string {
  if (s.status === "LIVE" || s.status === "PAUSED") return "live";
  if (s.status === "SUSPENDED") return "suspended";
  if (s.agentReviews[0]?.result === "qualified") return "agent_confirmed_awaiting_publish";
  if (s.agentReviews[0]?.result === "not_qualified") return "agent_not_qualified";
  if (s.status === "IN_REVIEW") return "in_review_queue";
  if (s.status === "UNVERIFIED") return s.intake ? "draft" : "number_not_confirmed";
  return "setting_up";
}

/** A store as agents see it: store data only, never the owner's or members' details. */
export function agentStoreJson(s: AgentViewStore) {
  const p = s.profile;
  const steps = stepsFor(s).filter((x) => x.key !== "account");
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    category: s.category.name,
    source: s.intake ? "agent" : "signup",
    status: s.status.toLowerCase(),
    review_stage: reviewStage(s),
    live: s.status === "LIVE" || s.status === "PAUSED",
    page_url: `${app()}/s/${s.slug}`,
    created_at: s.createdAt.toISOString(),
    owner_confirmed: s.users.length > 0 || !!s.ownerConfirmedBy,
    about: p?.about ?? null,
    area: p?.area ?? null,
    instagram: p?.instagram ?? null,
    website: p?.website ?? null,
    sell_type: s.sellType,
    offer_text: s.intake?.offerText ?? null,
    order_note: s.intake?.orderNote ?? null,
    consent_given_at: s.intake?.consentAt.toISOString() ?? null,
    dm_source: s.intake?.dmSource ?? null,
    created_by_agent: s.intake?.agent ?? null,
    src: s.src,
    logo_url: (() => {
      const l = s.photos.find((ph) => ph.kind === "LOGO");
      return l ? absolute(l.url) : null;
    })(),
    photo_urls: s.photos.filter((ph) => ph.kind === "GALLERY").map((ph) => absolute(ph.url)),
    perks: s.perks.map((k) => ({
      type: k.type,
      value: k.value,
      title: k.title,
      min_spend_usd: k.minSpendCents === null ? null : k.minSpendCents / 100,
      valid_where: k.validWhere,
      terms: k.terms,
      status: k.status.toLowerCase(),
    })),
    missing_before_publish: steps.filter((x) => !x.done).map((x) => x.title),
    latest_agent_review: s.agentReviews[0]
      ? {
          result: s.agentReviews[0].result,
          reason: s.agentReviews[0].reason,
          agent: s.agentReviews[0].agent,
          at: s.agentReviews[0].createdAt.toISOString(),
        }
      : null,
  };
}

export async function agentGetStore(storeId: string) {
  const s = await db.store.findFirst({ where: { id: storeId, demo: false }, include: AGENT_VIEW });
  if (!s) throw new AppError("STORE_NOT_FOUND");
  return agentStoreJson(s);
}

/** GET /api/agent/stores: pending (default), live or all, newest first, at most 100. */
export async function agentListStores(status: "pending" | "live" | "all" = "pending") {
  const where: Prisma.StoreWhereInput =
    status === "pending"
      ? PENDING_WHERE
      : status === "live"
        ? { demo: false, status: { in: ["LIVE", "PAUSED"] } }
        : { demo: false, NOT: { status: "UNVERIFIED", intake: { is: null } } };
  const rows = await db.store.findMany({
    where,
    include: AGENT_VIEW,
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return rows.map(agentStoreJson);
}

// ─── Agent review ────────────────────────────────────────────────────────────

export const agentReviewSchema = z
  .object({
    result: z.enum(["qualified", "not_qualified"], {
      message: "result is qualified or not_qualified.",
    }),
    checklist: z
      .array(
        z
          .object({
            item: z.string().trim().min(1).max(200),
            passed: z.boolean(),
            note: z.string().trim().max(300).optional(),
          })
          .strict(),
      )
      .min(1, "Send the checklist you checked against.")
      .max(30),
    reason: z.string().trim().min(1, "Give a short reason.").max(500),
  })
  .strict();
export type AgentReviewInput = z.infer<typeof agentReviewSchema>;

/** Record an agent's check of a pending store. Never changes the store's status. */
export async function recordAgentReview(
  storeId: string,
  input: AgentReviewInput,
  agent: AgentKey,
  now = new Date(),
) {
  return transaction(async (tx) => {
    const store = await tx.store.findFirst({ where: { id: storeId, ...PENDING_WHERE } });
    if (!store) {
      const exists = await tx.store.findFirst({ where: { id: storeId, demo: false } });
      throw new AppError(exists ? "STORE_NOT_PENDING" : "STORE_NOT_FOUND");
    }
    const review = await tx.agentReview.create({
      data: {
        storeId,
        apiKeyId: agent.id,
        agent: agent.name,
        result: input.result,
        checklist: input.checklist as Prisma.InputJsonValue,
        reason: input.reason,
        createdAt: now,
      },
    });
    await audit(tx, null, `agent.store.review.${input.result}`, `store:${storeId}`, {
      agent: agent.name,
      apiKeyId: agent.id,
      reviewId: review.id,
    });
    return review;
  });
}

/** What agents check against (Settings → Store qualifications), and the categories. */
export async function agentCriteria() {
  const [checklist, categories] = await Promise.all([
    getSetting(db, "storeQualifications"),
    db.category.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return {
    checklist,
    categories,
    note: "A qualified review marks the store 'agent-confirmed, awaiting publish'. Only Loop's admin publishes.",
  };
}

// ─── Admin publishes ─────────────────────────────────────────────────────────

/**
 * Admin publishes an agent-made store. With no owner yet, Raoul must confirm he checked the
 * WhatsApp number with the store (`numberConfirmed`). The store then goes through the same
 * review approval as a store from /store/signup (decideReview): page, photos and perk go live.
 */
export async function publishAgentStore(
  storeId: string,
  adminId: string,
  opts: { numberConfirmed: boolean; foundingCredit: boolean },
  now = new Date(),
) {
  const itemId = await transaction(async (tx) => {
    await lockStore(tx, storeId);
    const store = await tx.store.findUnique({
      where: { id: storeId },
      include: { ...SETUP_INCLUDE, intake: true, users: { where: { role: "STORE_OWNER" } } },
    });
    if (!store) throw new AppError("STORE_NOT_FOUND");
    if (!store.intake)
      throw new AppError("INVALID_INPUT", "Only stores made by agents are published here.");
    let status = store.status;
    if (status === "UNVERIFIED") {
      if (!opts.numberConfirmed)
        throw new AppError(
          "INVALID_INPUT",
          "Confirm the WhatsApp number with the store first, or wait for the owner to sign in with it.",
          { fields: { numberConfirmed: "Tick this once you've checked the number." } },
        );
      await tx.store.update({
        where: { id: storeId },
        data: {
          status: "SETTING_UP",
          verifiedAt: store.verifiedAt ?? now,
          ownerConfirmedBy: `admin:${adminId}`,
        },
      });
      await audit(tx, adminId, "store.number_confirmed", `store:${storeId}`, {
        phone: store.signupPhone,
      });
      status = "SETTING_UP";
    }
    if (status === "SETTING_UP") {
      const missing = stepsFor(store).filter((s) => !s.done && s.key !== "account");
      if (missing.length)
        throw new AppError(
          "SETUP_INCOMPLETE",
          `Still missing: ${missing.map((m) => m.title.toLowerCase()).join(", ")}.`,
        );
      const item = await submitStoreTx(tx, storeId);
      await audit(tx, adminId, "store.submit", `store:${storeId}`, { by: "admin publish" });
      return item.id;
    }
    if (status === "IN_REVIEW") {
      const item = await tx.reviewItem.findFirst({
        where: { kind: "STORE", refId: storeId, status: "WAITING" },
      });
      if (item) return item.id;
      return (await submitStoreTx(tx, storeId)).id;
    }
    throw new AppError("STORE_NOT_PENDING");
  });
  // A failure here leaves the store in the review queue, where it can be approved as usual.
  await decideReview(itemId, "approve", adminId, { foundingCredit: opts.foundingCredit }, now);
}

// ─── Owner signs in ──────────────────────────────────────────────────────────

/**
 * Called after a WhatsApp code is confirmed. Links the user as owner of any agent-made store
 * registered with their number that has no owner yet (the code is the number's confirmation).
 * Returns the store ids linked.
 */
export async function claimAgentStores(userId: string, now = new Date()): Promise<string[]> {
  return transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId } });
    if (!user?.verifiedAt || user.deletedAt) return [];
    const stores = await tx.store.findMany({
      where: {
        signupPhone: user.phone,
        demo: false,
        intake: { isNot: null },
        status: { not: "SUSPENDED" },
        users: { none: { role: "STORE_OWNER" } },
      },
    });
    for (const s of stores) {
      await tx.storeUser.create({ data: { storeId: s.id, userId, role: "STORE_OWNER" } });
      await tx.store.update({
        where: { id: s.id },
        data: {
          status: s.status === "UNVERIFIED" ? "SETTING_UP" : s.status,
          verifiedAt: s.verifiedAt ?? now,
          ownerConfirmedBy: s.ownerConfirmedBy ?? "code",
        },
      });
      await audit(tx, userId, "store.claim", `store:${s.id}`, { by: "whatsapp code" });
    }
    if (stores.length && !user.roles.includes("STORE_OWNER"))
      await tx.user.update({
        where: { id: userId },
        data: { roles: [...user.roles, "STORE_OWNER"], name: user.name ?? stores[0].name },
      });
    return stores.map((s) => s.id);
  });
}
