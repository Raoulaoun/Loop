import { db } from "@/lib/db";
import type { LedgerType, PerkStatus, StoreStatus } from "@/lib/generated/prisma/client";
import { settingDefaults } from "@/lib/settings";

export const TABLES = [
  "AgentCall",
  "AgentReview",
  "AgentIntake",
  "BotExport",
  "PasswordAttempt",
  "JoinVisit",
  "LinkClick",
  "ApiKey",
  "AuditLog",
  "ErrorLog",
  "ReviewItem",
  "Message",
  "PartnerEarning",
  "Dispute",
  "LedgerEntry",
  "TopupRequest",
  "Lead",
  "Claim",
  "Perk",
  "StorePhoto",
  "StoreProfile",
  "StoreUser",
  "Consent",
  "Member",
  "Campaign",
  "Store",
  "Category",
  "Partner",
  "Session",
  "PhoneVerification",
  "MemberSignup",
  "User",
  "Setting",
];

/** Tests run outside the Christmas offer unless they set a window (tests/rules/christmas.test.ts). */
export const PAST_WINDOW = { firstDay: "2000-01-01", lastDay: "2000-01-02" };

export async function resetDb() {
  await db.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} CASCADE`);
  for (const [key, value] of Object.entries({ ...settingDefaults, christmasWindow: PAST_WINDOW }))
    await db.setting.create({ data: { key, value } });
}

let seq = 0;
const next = () => ++seq;
export const phone = () => `+99996170${String(100000 + next()).slice(-6)}`;

export async function makeAdmin() {
  return db.user.create({
    data: { phone: phone(), name: "Admin", roles: ["ADMIN"], verifiedAt: new Date() },
  });
}

export async function makeStore(
  opts: {
    price?: number;
    cap?: number | null;
    status?: StoreStatus;
    name?: string;
    introducerId?: string;
    liveAt?: Date;
  } = {},
) {
  const n = next();
  const category = await db.category.create({
    data: { name: `Category ${n}`, leadPriceCents: opts.price ?? 150 },
  });
  const owner = await db.user.create({
    data: { phone: phone(), name: `Owner ${n}`, roles: ["STORE_OWNER"], verifiedAt: new Date() },
  });
  const store = await db.store.create({
    data: {
      slug: `store-${n}`,
      name: opts.name ?? `Store ${n}`,
      categoryId: category.id,
      sellType: "ONLINE",
      status: opts.status ?? "LIVE",
      leadPriceCents: opts.price ?? 150,
      monthlyCapCents: opts.cap ?? null,
      introducerId: opts.introducerId,
      liveAt: opts.liveAt ?? new Date("2026-01-01T00:00:00Z"),
      users: { create: { userId: owner.id, role: "STORE_OWNER" } },
    },
  });
  return { store, owner };
}

export async function makePerk(
  storeId: string,
  opts: {
    status?: PerkStatus;
    endsAt?: Date;
    monthlyClaimCap?: number;
    codeValidDays?: number;
  } = {},
) {
  return db.perk.create({
    data: {
      storeId,
      type: "PERCENT_OFF",
      value: "15",
      title: "15% off first order",
      validWhere: "ONLINE",
      status: opts.status ?? "LIVE",
      endsAt: opts.endsAt,
      monthlyClaimCap: opts.monthlyClaimCap,
      codeValidDays: opts.codeValidDays ?? 30,
    },
  });
}

export async function makeMember(
  opts: {
    name?: string;
    partnerId?: string;
    joinedAt?: Date;
    activatedAt?: Date | null;
    inviteCode?: string;
    deviceId?: string;
  } = {},
) {
  const n = next();
  const user = await db.user.create({
    data: {
      phone: phone(),
      name: opts.name ?? `Member ${n}`,
      roles: ["MEMBER"],
      verifiedAt: new Date(),
    },
  });
  return db.member.create({
    data: {
      userId: user.id,
      memberNo: `9000 ${String(n).padStart(4, "0")}`,
      inviteCode: opts.inviteCode ?? `MEM${n}X`,
      partnerId: opts.partnerId,
      sourceType: opts.partnerId ? "PARTNER" : "NONE",
      joinedAt: opts.joinedAt ?? new Date(),
      activatedAt: opts.activatedAt === undefined ? null : opts.activatedAt,
      deviceId: opts.deviceId,
    },
    include: { user: true },
  });
}

/** Add a credit line directly (TOPUP is cash; BONUS/FOUNDING are not). */
export async function credit(
  storeId: string,
  type: Extract<LedgerType, "TOPUP" | "BONUS" | "FOUNDING">,
  cents: number,
  at = new Date(),
) {
  return db.ledgerEntry.create({
    data: {
      storeId,
      type,
      amountCents: cents,
      cashCents: type === "TOPUP" ? cents : 0,
      status: "FINAL",
      finalAt: at,
      createdAt: at,
    },
  });
}

export async function makePartner(
  opts: {
    code?: string;
    type?: "CREATOR" | "STORE_INTRODUCER";
    status?: "APPLIED" | "APPROVED";
    shareBps?: number;
    months?: number;
  } = {},
) {
  const n = next();
  const user = await db.user.create({
    data: { phone: phone(), name: `Partner ${n}`, roles: ["PARTNER"], verifiedAt: new Date() },
  });
  return db.partner.create({
    data: {
      userId: user.id,
      type: opts.type ?? "CREATOR",
      displayName: `@partner${n}`,
      code: opts.code ?? `PARTNER${n}`,
      status: opts.status ?? "APPROVED",
      shareBps: opts.shareBps ?? 2500,
      months: opts.months ?? 12,
    },
  });
}

export async function ledgerOf(storeId: string) {
  return db.ledgerEntry.findMany({ where: { storeId }, orderBy: { createdAt: "asc" } });
}
