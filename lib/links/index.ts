import { createHash, randomBytes } from "node:crypto";
import type { LinkKind } from "@/lib/generated/prisma/client";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { addDays, beirutDayKey } from "@/lib/time";
import { transaction, type Tx } from "@/lib/tx";

// Shareable links and how they perform. Admin only, plus the links API (/api/v1) for
// Loop's own campaign links.
//
//  PARTNER   /r/<partner code>        MEMBER  /r/<member invite code>
//  SHOP      /join?shop=<store slug>   CAMPAIGN /go/<campaign slug> (made in admin or by the API)
//
// A click is one visit through a link, by one device (the random loop_device cookie, no IP).
// Link-preview fetchers (WhatsApp, Instagram, ...) and repeat visits by the same device to
// the same link within 30 minutes are not counted. Sign-ups, active members, paid leads and
// revenue come from members' own records (rule 11 attribution, the shop link, the campaign).

const REPEAT_WINDOW_MS = 30 * 60_000;

const BOT_UA =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|whatsapp|telegram|twitter|slack|discord|linkedin|skype|vkshare|pinterest|embedly|quora|outbrain|bitly|curl|wget|python|node-fetch|axios|go-http|java\/|headless|lighthouse/i;

/** A link preview, crawler or script rather than a person. */
export function isBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}

/** Record one click (skipped for bots and repeat visits). Returns whether it counted. */
export async function recordClick(
  input: { kind: LinkKind; ref: string; visitorId: string | null; userAgent: string | null },
  now = new Date(),
): Promise<boolean> {
  if (isBot(input.userAgent) || !input.visitorId || !input.ref) return false;
  const ref = input.ref.slice(0, 60);
  const visitorId = input.visitorId.slice(0, 64);
  return transaction(async (tx) => {
    const recent = await tx.linkClick.findFirst({
      where: {
        kind: input.kind,
        ref,
        visitorId,
        createdAt: { gt: new Date(now.getTime() - REPEAT_WINDOW_MS) },
      },
    });
    if (recent) return false;
    await tx.linkClick.create({ data: { kind: input.kind, ref, visitorId, createdAt: now } });
    return true;
  });
}

/** Record a click without ever breaking the page the visitor is opening. */
export async function recordClickSafely(...args: Parameters<typeof recordClick>) {
  try {
    await recordClick(...args);
  } catch (e) {
    console.error("link click not recorded", e);
  }
}

// ─── Campaign links ────────────────────────────────────────────────────────────

/** Pages a campaign link may open. */
export const CAMPAIGN_TARGETS = ["/", "/perks", "/join", "/for-stores", "/earn"] as const;

export function campaignUrl(slug: string) {
  return `${process.env.APP_URL ?? ""}/go/${slug}`;
}

/** "Insta Dec!" → "insta-dec". Lowercase letters, digits and dashes, 2–40 long. */
export function normalizeSlug(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** A campaign target: one of CAMPAIGN_TARGETS or a live store page /s/<slug>. Else INVALID_INPUT. */
async function checkTarget(tx: Tx, raw: string | null | undefined): Promise<string> {
  const target = (raw ?? "/").trim() || "/";
  if ((CAMPAIGN_TARGETS as readonly string[]).includes(target)) return target;
  const store = /^\/s\/([a-z0-9-]{1,60})$/.exec(target);
  if (store) {
    const s = await tx.store.findUnique({ where: { slug: store[1] } });
    if (s && !s.demo && ["LIVE", "PAUSED"].includes(s.status)) return target;
  }
  throw new AppError(
    "INVALID_INPUT",
    "The link can open the home page, /perks, /join, /for-stores, /earn or a store page /s/<store>.",
  );
}

/** Make a campaign link. `actor` is "admin:<userId>" or "api:<key name>"; audited either way. */
export async function createCampaign(
  input: { name: string; slug?: string | null; channel?: string | null; target?: string | null },
  actor: { adminId: string | null; label: string },
) {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (!name) throw new AppError("INVALID_INPUT", "Give the link a name.");
  const slug = normalizeSlug(input.slug?.trim() || name);
  if (slug.length < 2)
    throw new AppError("INVALID_INPUT", "The link name needs at least 2 letters or numbers.");
  const channel = input.channel?.trim().toLowerCase().slice(0, 30) || null;
  return transaction(async (tx) => {
    const target = await checkTarget(tx, input.target);
    if (await tx.campaign.findUnique({ where: { slug } }))
      throw new AppError("SLUG_TAKEN", `The link /go/${slug} already exists. Pick another name.`);
    const campaign = await tx.campaign.create({
      data: { slug, name, channel, target, createdBy: actor.label },
    });
    await audit(tx, actor.adminId, "campaign.created", `campaign:${campaign.id}`, {
      slug,
      target,
      channel,
      by: actor.label,
    });
    return campaign;
  });
}

/** Stop a campaign link: /go/<slug> then opens the home page and no longer counts. Kept for its stats. */
export async function archiveCampaign(
  slug: string,
  actor: { adminId: string | null; label: string },
) {
  return transaction(async (tx) => {
    const c = await tx.campaign.findUnique({ where: { slug } });
    if (!c) throw new AppError("NOT_FOUND");
    if (c.archivedAt) return c;
    const done = await tx.campaign.update({
      where: { id: c.id },
      data: { archivedAt: new Date() },
    });
    await audit(tx, actor.adminId, "campaign.archived", `campaign:${c.id}`, {
      slug,
      by: actor.label,
    });
    return done;
  });
}

// ─── Performance ───────────────────────────────────────────────────────────────

export type LinkRow = {
  kind: LinkKind;
  ref: string;
  owner: string;
  url: string;
  clicks: number;
  visitors: number;
  signups: number;
  active: number;
  paidLeads: number;
  revenueCents: number;
  /** Visitors who clicked and then joined on the same device (members' loop_device). */
  converted: number;
  /** converted ÷ unique visitors, 0–1; null without visitors. */
  conversion: number | null;
  /** Campaign only. */
  channel?: string | null;
  target?: string;
  archived?: boolean;
  createdAt?: Date;
};

export type Period = { from: Date; to: Date };

/** Last `days` days up to now; days = 0 means all time. */
export function periodOf(days: number, now = new Date()): Period {
  return { from: days > 0 ? addDays(now, -days) : new Date(0), to: now };
}

function linkUrl(kind: LinkKind, ref: string) {
  const base = process.env.APP_URL ?? "";
  if (kind === "SHOP") return `${base}/join?shop=${ref}`;
  if (kind === "CAMPAIGN") return `${base}/go/${ref}`;
  return `${base}/r/${ref}`;
}

const key = (kind: LinkKind, ref: string) => `${kind}:${ref}`;

/**
 * One row per link with activity in the period: clicks and unique visitors in the period,
 * sign-ups in the period through it (by link or typed code), conversion (visitors who clicked
 * and joined on the same device ÷ visitors), how many of those claimed a perk, and the paid leads
 * and revenue (cash, after refunds, to date) those sign-ups brought. Demo accounts are left out.
 */
export async function linkStats(
  period: Period,
  filter: { kind?: LinkKind; ref?: string } = {},
): Promise<LinkRow[]> {
  const rows = new Map<string, LinkRow>();
  const row = (kind: LinkKind, ref: string) => {
    const k = key(kind, ref);
    let r = rows.get(k);
    if (!r) {
      r = {
        kind,
        ref,
        owner: "",
        url: linkUrl(kind, ref),
        clicks: 0,
        visitors: 0,
        signups: 0,
        active: 0,
        paidLeads: 0,
        revenueCents: 0,
        converted: 0,
        conversion: null,
      };
      rows.set(k, r);
    }
    return r;
  };
  const wanted = (kind: LinkKind, ref: string) =>
    (!filter.kind || filter.kind === kind) && (!filter.ref || filter.ref === ref);

  // Clicks and unique visitors.
  const range = { gte: period.from, lt: period.to };
  const clickWhere = { createdAt: range, ...filter };
  const clicks = await db.linkClick.groupBy({
    by: ["kind", "ref"],
    where: clickWhere,
    _count: { _all: true },
  });
  for (const c of clicks) row(c.kind, c.ref).clicks = c._count._all;
  const visitors = await db.linkClick.groupBy({
    by: ["kind", "ref", "visitorId"],
    where: clickWhere,
  });
  const clickers = new Map<string, Set<string>>(); // link key → devices that clicked
  for (const v of visitors) {
    row(v.kind, v.ref).visitors += 1;
    const k = key(v.kind, v.ref);
    if (!clickers.has(k)) clickers.set(k, new Set());
    clickers.get(k)!.add(v.visitorId);
  }
  const converted = new Map<string, number>(); // link key → clickers who then joined

  // Sign-ups through each link in the period.
  const members = await db.member.findMany({
    where: { joinedAt: range, user: { demo: false } },
    select: {
      id: true,
      deviceId: true,
      sourceType: true,
      sourceCode: true,
      activatedAt: true,
      store: { select: { slug: true } },
      campaign: { select: { slug: true } },
    },
  });
  const linksOf = new Map<string, string[]>(); // member id → link keys
  for (const m of members) {
    const links: [LinkKind, string][] = [];
    if (m.sourceType === "PARTNER" && m.sourceCode) links.push(["PARTNER", m.sourceCode]);
    if (m.sourceType === "MEMBER_REFERRAL" && m.sourceCode) links.push(["MEMBER", m.sourceCode]);
    if (m.store) links.push(["SHOP", m.store.slug]);
    if (m.campaign) links.push(["CAMPAIGN", m.campaign.slug]);
    const keys: string[] = [];
    for (const [kind, ref] of links) {
      if (!wanted(kind, ref)) continue;
      const r = row(kind, ref);
      r.signups += 1;
      if (m.activatedAt) r.active += 1;
      const k = key(kind, ref);
      if (m.deviceId && clickers.get(k)?.has(m.deviceId))
        converted.set(k, (converted.get(k) ?? 0) + 1);
      keys.push(k);
    }
    if (keys.length) linksOf.set(m.id, keys);
  }

  // Paid leads and revenue those sign-ups brought (cash only, refunds taken off).
  const leads = linksOf.size
    ? await db.lead.findMany({
        where: { memberId: { in: [...linksOf.keys()] } },
        select: {
          memberId: true,
          priceCents: true,
          ledger: {
            where: { type: { in: ["LEAD_CHARGE", "REFUND"] }, status: { not: "VOID" } },
            select: { type: true, cashCents: true },
          },
        },
      })
    : [];
  for (const l of leads) {
    const charge = l.ledger.find((e) => e.type === "LEAD_CHARGE");
    const refund = l.ledger.find((e) => e.type === "REFUND");
    const paid = l.priceCents > 0 && !!charge && !refund;
    const cash = (charge ? -charge.cashCents : 0) - (refund ? refund.cashCents : 0);
    for (const k of linksOf.get(l.memberId) ?? []) {
      const r = rows.get(k)!;
      if (paid) r.paidLeads += 1;
      r.revenueCents += cash;
    }
  }

  // Owners: partner, member, shop or campaign name. Demo shops and members are dropped.
  const refsOf = (kind: LinkKind) =>
    [...rows.values()].filter((r) => r.kind === kind).map((r) => r.ref);
  const [partners, inviters, shops, campaigns] = await Promise.all([
    db.partner.findMany({ where: { code: { in: refsOf("PARTNER") } } }),
    db.member.findMany({
      where: { inviteCode: { in: refsOf("MEMBER") } },
      select: { inviteCode: true, user: { select: { name: true, demo: true } } },
    }),
    db.store.findMany({ where: { slug: { in: refsOf("SHOP") } } }),
    db.campaign.findMany({ where: { slug: { in: refsOf("CAMPAIGN") } } }),
  ]);
  const drop = new Set<string>();
  for (const p of partners) rows.get(key("PARTNER", p.code!))!.owner = p.displayName;
  for (const m of inviters) {
    if (m.user.demo) drop.add(key("MEMBER", m.inviteCode));
    else rows.get(key("MEMBER", m.inviteCode))!.owner = m.user.name ?? "Member";
  }
  for (const s of shops) {
    if (s.demo) drop.add(key("SHOP", s.slug));
    else rows.get(key("SHOP", s.slug))!.owner = s.name;
  }
  for (const c of campaigns)
    Object.assign(rows.get(key("CAMPAIGN", c.slug))!, {
      owner: c.name,
      channel: c.channel,
      target: c.target,
      archived: !!c.archivedAt,
      createdAt: c.createdAt,
    });
  // Campaigns show even before their first click.
  if (!filter.kind || filter.kind === "CAMPAIGN")
    for (const c of await db.campaign.findMany({
      where: { archivedAt: null, ...(filter.ref ? { slug: filter.ref } : {}) },
    }))
      if (!rows.has(key("CAMPAIGN", c.slug)))
        Object.assign(row("CAMPAIGN", c.slug), {
          owner: c.name,
          channel: c.channel,
          target: c.target,
          archived: false,
          createdAt: c.createdAt,
        });

  return [...rows.entries()]
    .filter(([k, r]) => !drop.has(k) && r.owner)
    .map(([k, r]) => ({
      ...r,
      converted: converted.get(k) ?? 0,
      conversion: r.visitors ? (converted.get(k) ?? 0) / r.visitors : null,
    }))
    .sort((a, b) => b.signups - a.signups || b.clicks - a.clicks || a.ref.localeCompare(b.ref));
}

/** Clicks, unique visitors and sign-ups per Beirut day for one link, oldest first. */
export async function linkDaily(kind: LinkKind, ref: string, period: Period) {
  const range = { gte: period.from, lt: period.to };
  const clicks = await db.linkClick.findMany({
    where: { kind, ref, createdAt: range },
    select: { createdAt: true, visitorId: true },
  });
  const memberWhere =
    kind === "PARTNER"
      ? { sourceType: "PARTNER" as const, sourceCode: ref }
      : kind === "MEMBER"
        ? { sourceType: "MEMBER_REFERRAL" as const, sourceCode: ref }
        : kind === "SHOP"
          ? { store: { slug: ref } }
          : { campaign: { slug: ref } };
  const members = await db.member.findMany({
    where: { ...memberWhere, joinedAt: range, user: { demo: false } },
    select: { joinedAt: true },
  });
  const days = new Map<
    string,
    { day: string; clicks: number; visitors: Set<string>; signups: number }
  >();
  const day = (at: Date) => {
    const d = beirutDayKey(at);
    if (!days.has(d)) days.set(d, { day: d, clicks: 0, visitors: new Set(), signups: 0 });
    return days.get(d)!;
  };
  for (const c of clicks) {
    const d = day(c.createdAt);
    d.clicks += 1;
    d.visitors.add(c.visitorId);
  }
  for (const m of members) day(m.joinedAt).signups += 1;
  return [...days.values()]
    .sort((a, b) => a.day.localeCompare(b.day))
    .map((d) => ({ day: d.day, clicks: d.clicks, visitors: d.visitors.size, signups: d.signups }));
}

// ─── API keys ──────────────────────────────────────────────────────────────────

const hashKey = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Make an API key. The full key is returned once and never stored. */
/**
 * What a key opens. "links": the links API (/api/v1). "agent": the agent API (/api/agent):
 * create stores as drafts, record store reviews, make promoter codes. A key opens one only.
 */
export type ApiKeyScope = "links" | "agent";
export const API_KEY_SCOPES: ApiKeyScope[] = ["links", "agent"];

export async function createApiKey(name: string, adminId: string, scope: ApiKeyScope = "links") {
  const label = name.trim().replace(/\s+/g, " ").slice(0, 60);
  if (!label) throw new AppError("INVALID_INPUT", "Name the key, e.g. Grok.");
  if (!API_KEY_SCOPES.includes(scope))
    throw new AppError("INVALID_INPUT", "Pick what the key opens.");
  const raw = `loop_${randomBytes(24).toString("base64url")}`;
  return transaction(async (tx) => {
    const k = await tx.apiKey.create({
      data: {
        name: label,
        prefix: raw.slice(0, 9),
        hash: hashKey(raw),
        scope,
        createdById: adminId,
      },
    });
    await audit(tx, adminId, "apikey.created", `apikey:${k.id}`, { name: label, scope });
    return { id: k.id, name: label, key: raw };
  });
}

export async function revokeApiKey(id: string, adminId: string) {
  return transaction(async (tx) => {
    const k = await tx.apiKey.findUnique({ where: { id } });
    if (!k) throw new AppError("NOT_FOUND");
    if (k.revokedAt) return;
    await tx.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, adminId, "apikey.revoked", `apikey:${id}`, { name: k.name });
  });
}

/** The key behind an `Authorization: Bearer loop_…` header, for this scope, or null. Marks it used. */
export async function verifyApiKey(header: string | null, scope: ApiKeyScope = "links") {
  const raw = /^Bearer\s+(loop_[A-Za-z0-9_-]{20,})$/.exec(header?.trim() ?? "")?.[1];
  if (!raw) return null;
  const k = await db.apiKey.findUnique({ where: { hash: hashKey(raw) } });
  if (!k || k.revokedAt || k.scope !== scope) return null;
  await db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } });
  return k;
}
