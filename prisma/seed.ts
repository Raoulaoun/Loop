/**
 * Seed: recreates the sample data from the Loop website canvas so every screen
 * can be checked against its design. See docs/seed-data.md for what is seeded
 * and where it departs from the canvas.
 *
 * Safety: the seed wipes the database first. It refuses to run if any user has
 * a phone number outside the +999 test prefix, so it can never erase real data.
 *
 * Dates are relative to the moment the seed runs ("Dec 5" on the canvas = today),
 * so pending/final charges and expired codes stay correct whenever you re-seed.
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  type ConsentScope,
  type DisputeReason,
  type LedgerStatus,
  type LedgerType,
  type MemberSourceType,
  type PauseReason,
  type PerkStatus,
  type PerkType,
  type Role,
  type SellType,
  type StoreStatus,
  type ValidWhere,
} from "../lib/generated/prisma/client";
import { settingDefaults } from "../lib/settings";
import { TEST_PHONE_PREFIX, isTestPhone } from "../lib/whatsapp/test-numbers";

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

// ─── Time helpers ─────────────────────────────────────────────────────────────

const NOW = new Date();
const DAY = 24 * 60 * 60 * 1000;
/** A moment `days` days ago, at `hoursBack` hours before the current time of day. */
const ago = (days: number, hoursBack = 2) =>
  new Date(NOW.getTime() - days * DAY - hoursBack * 3_600_000);
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
const PENDING_DAYS = settingDefaults.pendingDays;

/** Canvas numbers like "+961 71 482 913" become "+99996171482913" (test prefix, same digits). */
const testPhone = (lebanese: string) => TEST_PHONE_PREFIX + lebanese.replace(/\D/g, "");

// ─── Wording shown to members (stored verbatim with each consent) ─────────────

const WORDING = {
  LOOP_GENERAL: {
    text: "I agree that Loop keeps my details to send me perks, news and surveys.",
    ver: "loop-general-v1",
  },
  WHATSAPP_ALERTS: { text: "Send me new perks on WhatsApp.", ver: "whatsapp-alerts-v1" },
  STORE_CONTACT: { text: (store: string) => `Let ${store} contact me`, ver: "store-contact-v1" },
} as const;

// ─── Sample data ──────────────────────────────────────────────────────────────

const CATEGORIES = [
  { key: "cafes", name: "Cafés", leadPriceCents: 50 },
  { key: "fashion", name: "Fashion and Beauty", leadPriceCents: 150 },
  { key: "fitness", name: "Fitness", leadPriceCents: 300 },
  { key: "electronics", name: "Electronics and home", leadPriceCents: 500 },
] as const;
type CategoryKey = (typeof CATEGORIES)[number]["key"];

type StoreSeed = {
  key: string;
  slug: string;
  name: string;
  category: CategoryKey;
  sellType: SellType;
  status: StoreStatus;
  pauseReason?: PauseReason;
  owner: { name: string; phone: string; email?: string };
  area: string;
  about: string;
  instagram?: string;
  website?: string;
  hours?: string;
  address?: string;
  createdDaysAgo: number;
  liveDaysAgo?: number;
  introducer?: "CEDARGROWTH";
  monthlyCapCents?: number;
  internalNotes?: string;
};

const STORES: StoreSeed[] = [
  {
    key: "linas",
    slug: "linas-closet",
    name: "Lina's Closet",
    category: "fashion",
    sellType: "ONLINE",
    status: "LIVE",
    owner: {
      name: "Lina A.",
      phone: testPhone("+961 71 208 554"),
      email: "lina@linascloset.example",
    },
    area: "Dbayeh",
    about: "Everyday dresses and basics, picked by Lina and delivered across Lebanon.",
    instagram: "linascloset.lb",
    website: "https://linascloset.example",
    hours: "Orders every day, delivery in 2–3 days",
    createdDaysAgo: 52, // canvas: on Loop since Oct 14
    liveDaysAgo: 51, // canvas: approved Oct 15
    introducer: "CEDARGROWTH",
    monthlyCapCents: 10_000,
    internalNotes:
      "Signed at founding with 20 free leads. Prefers WhatsApp voice notes. Ask about a second branch in Jounieh.",
  },
  {
    key: "atelier",
    slug: "atelier-nour",
    name: "Atelier Nour",
    category: "fashion",
    sellType: "PHYSICAL",
    status: "LIVE",
    owner: { name: "Nour B.", phone: testPhone("+961 70 100 002") },
    area: "Achrafieh",
    about: "Handmade pieces and small-batch collections from a studio in Achrafieh.",
    instagram: "ateliernour",
    hours: "Mon–Sat 10:00–19:00",
    address: "Sursock Street, Achrafieh",
    createdDaysAgo: 66,
    liveDaysAgo: 65,
  },
  {
    key: "bean",
    slug: "bean-corner-cafe",
    name: "Bean Corner Café",
    category: "cafes",
    sellType: "PHYSICAL",
    status: "PAUSED",
    pauseReason: "BALANCE",
    owner: { name: "Ziad M.", phone: testPhone("+961 70 100 003") },
    area: "Mar Mikhael",
    about: "Specialty coffee and fresh cookies on the Mar Mikhael stairs.",
    instagram: "beancorner.cafe",
    hours: "Every day 08:00–20:00",
    address: "Armenia Street, Mar Mikhael",
    createdDaysAgo: 48,
    liveDaysAgo: 46,
  },
  {
    key: "pulse",
    slug: "pulse-fitness-jounieh",
    name: "Pulse Fitness Jounieh",
    category: "fitness",
    sellType: "PHYSICAL",
    status: "LIVE",
    owner: { name: "Tony R.", phone: testPhone("+961 70 100 004") },
    area: "Jounieh",
    about: "Classes, open gym and personal training by the sea in Jounieh.",
    instagram: "pulsefitness.jounieh",
    hours: "Mon–Sat 06:00–22:00",
    address: "Old Souk road, Jounieh",
    createdDaysAgo: 36,
    liveDaysAgo: 34,
    introducer: "CEDARGROWTH",
  },
  {
    key: "rosa",
    slug: "rosa-beauty-studio",
    name: "Rosa Beauty Studio",
    category: "fashion",
    sellType: "PHYSICAL",
    status: "IN_REVIEW",
    owner: { name: "Rosa H.", phone: testPhone("+961 70 100 005") },
    area: "Jal el Dib",
    about: "Nails, brows and lashes in a calm studio in Jal el Dib.",
    instagram: "rosabeautystudio",
    hours: "Tue–Sun 10:00–20:00",
    createdDaysAgo: 2,
  },
  {
    key: "sole",
    slug: "sole-stories",
    name: "Sole Stories",
    category: "fashion",
    sellType: "ONLINE",
    status: "LIVE",
    owner: { name: "Karl D.", phone: testPhone("+961 70 100 006") },
    area: "Online",
    about: "Sneakers and everyday shoes, shipped anywhere in Lebanon.",
    instagram: "solestories.lb",
    website: "https://solestories.example",
    createdDaysAgo: 57,
    liveDaysAgo: 56,
  },
  {
    key: "glow",
    slug: "glow-corner",
    name: "Glow Corner",
    category: "fashion",
    sellType: "PHYSICAL",
    status: "SETTING_UP",
    owner: { name: "Maya T.", phone: testPhone("+961 70 100 007") },
    area: "Hamra",
    about: "Skincare and make-up corner in Hamra.",
    createdDaysAgo: 1,
  },
  {
    key: "kitchen",
    slug: "kitchen-lab-delivery",
    name: "Kitchen Lab Delivery",
    category: "cafes",
    sellType: "ONLINE",
    status: "SUSPENDED",
    owner: { name: "Fadi K.", phone: testPhone("+961 70 100 008") },
    area: "Online",
    about: "Home-style meals delivered in Beirut.",
    createdDaysAgo: 42,
    liveDaysAgo: 41,
    internalNotes: "Suspended after members reported bulk messages. Do not resume without a call.",
  },
];

type PerkSeed = {
  key: string;
  store: string;
  type: PerkType;
  value: string;
  title: string;
  validWhere: ValidWhere;
  status: PerkStatus;
  codeValidDays?: number;
  minSpendCents?: number;
  terms?: string;
  createdDaysAgo: number;
};

const PERKS: PerkSeed[] = [
  {
    key: "linas15",
    store: "linas",
    type: "PERCENT_OFF",
    value: "15",
    title: "15% off first order",
    validWhere: "ONLINE",
    status: "LIVE",
    terms: "First order only. Not with other offers.",
    createdDaysAgo: 51,
  },
  {
    key: "linasTote",
    store: "linas",
    type: "FREE_ITEM",
    value: "Free tote",
    title: "Free tote over $80",
    validWhere: "ONLINE",
    status: "IN_REVIEW",
    minSpendCents: 8_000,
    createdDaysAgo: 0,
  },
  {
    key: "atelier10",
    store: "atelier",
    type: "PERCENT_OFF",
    value: "10",
    title: "10% off any piece",
    validWhere: "IN_STORE",
    status: "LIVE",
    createdDaysAgo: 65,
  },
  {
    key: "beanCookie",
    store: "bean",
    type: "FREE_ITEM",
    value: "Free cookie",
    title: "Free cookie with any coffee",
    validWhere: "IN_STORE",
    status: "LIVE",
    codeValidDays: 14,
    createdDaysAgo: 46,
  },
  {
    key: "pulseClass",
    store: "pulse",
    type: "FREE_ITEM",
    value: "Free trial class",
    title: "Free trial class",
    validWhere: "IN_STORE",
    status: "LIVE",
    createdDaysAgo: 34,
  },
  {
    key: "rosa20",
    store: "rosa",
    type: "PERCENT_OFF",
    value: "20",
    title: "20% off your first visit",
    validWhere: "IN_STORE",
    status: "IN_REVIEW",
    createdDaysAgo: 2,
  },
  {
    key: "sole10",
    store: "sole",
    type: "PERCENT_OFF",
    value: "10",
    title: "10% off sneakers",
    validWhere: "ONLINE",
    status: "LIVE",
    createdDaysAgo: 56,
  },
  {
    key: "glow15",
    store: "glow",
    type: "PERCENT_OFF",
    value: "15",
    title: "15% off skincare",
    validWhere: "IN_STORE",
    status: "DRAFT",
    createdDaysAgo: 1,
  },
  {
    key: "kitchen5",
    store: "kitchen",
    type: "AMOUNT_OFF",
    value: "5",
    title: "$5 off orders over $25",
    validWhere: "ONLINE",
    status: "PAUSED",
    minSpendCents: 2_500,
    createdDaysAgo: 41,
  },
];

type MemberSeed = {
  key: string;
  name: string;
  phone: string;
  memberNo: string;
  inviteCode: string;
  area: string;
  ageBand: string;
  interests: string[];
  joinedDaysAgo: number;
  sourceType: MemberSourceType;
  sourceCode?: string;
  partner?: "BEIRUTDEALS";
  referrer?: string;
  alerts: "ON" | "OFF" | "STOPPED";
};

// Canvas board N · Members. Phones keep the canvas digits under the test prefix.
const MEMBERS: MemberSeed[] = [
  {
    key: "maya",
    name: "Maya K.",
    phone: testPhone("+961 71 482 913"),
    memberNo: "1042 8813",
    inviteCode: "MAYA24",
    area: "Dbayeh",
    ageBand: "25–34",
    interests: ["Fashion", "Beauty"],
    joinedDaysAgo: 17,
    sourceType: "PARTNER",
    sourceCode: "BEIRUTDEALS",
    partner: "BEIRUTDEALS",
    alerts: "ON",
  },
  {
    key: "jad",
    name: "Jad H.",
    phone: testPhone("+961 76 330 548"),
    memberNo: "1039 2207",
    inviteCode: "JAD21",
    area: "Achrafieh",
    ageBand: "18–24",
    interests: ["Cafés", "Fashion"],
    joinedDaysAgo: 14,
    sourceType: "MEMBER_REFERRAL",
    sourceCode: "MAYA24",
    referrer: "maya",
    alerts: "OFF",
  },
  {
    key: "nour",
    name: "Nour S.",
    phone: testPhone("+961 3 914 207"),
    memberNo: "1036 5520",
    inviteCode: "NOUR12",
    area: "Jounieh",
    ageBand: "25–34",
    interests: ["Fitness", "Beauty", "Fashion"],
    joinedDaysAgo: 23,
    sourceType: "CONTENT",
    alerts: "ON",
  },
  {
    key: "karim",
    name: "Karim A.",
    phone: testPhone("+961 70 655 182"),
    memberNo: "1031 0448",
    inviteCode: "KARIM30",
    area: "Baabda",
    ageBand: "35–44",
    interests: ["Fitness"],
    joinedDaysAgo: 36,
    sourceType: "NONE",
    sourceCode: "HADIEATS",
    alerts: "ON",
  },
  {
    key: "rita",
    name: "Rita M.",
    phone: testPhone("+961 81 207 664"),
    memberNo: "1027 7731",
    inviteCode: "RITA22",
    area: "Hamra",
    ageBand: "18–24",
    interests: ["Fashion"],
    joinedDaysAgo: 44,
    sourceType: "CONTENT",
    alerts: "STOPPED",
  },
  {
    key: "elie",
    name: "Elie F.",
    phone: testPhone("+961 71 090 317"),
    memberNo: "1019 3365",
    inviteCode: "ELIE15",
    area: "Zalka",
    ageBand: "25–34",
    interests: ["Fashion", "Electronics"],
    joinedDaysAgo: 51,
    sourceType: "PARTNER",
    sourceCode: "BEIRUTDEALS",
    partner: "BEIRUTDEALS",
    alerts: "ON",
  },
];

type ClaimSeed = {
  member: string;
  perk: string;
  daysAgo: number;
  hoursBack?: number;
  optIn: boolean;
  used?: { daysAgo: number; orderTotalCents: number };
  dispute?: {
    reason: DisputeReason;
    daysAgo: number;
    note?: string;
    accepted?: { daysAgo: number };
  };
};

// Built from boards N · Members, D · Leads, J · Flagged leads and M · Store details.
const CLAIMS: ClaimSeed[] = [
  // Maya K.: 4 claims, 3 opt-ins, 1 used
  {
    member: "maya",
    perk: "atelier10",
    daysAgo: 5,
    optIn: true,
    used: { daysAgo: 5, orderTotalCents: 12_000 },
  },
  { member: "maya", perk: "pulseClass", daysAgo: 4, optIn: false },
  { member: "maya", perk: "sole10", daysAgo: 3, optIn: true },
  { member: "maya", perk: "linas15", daysAgo: 0, optIn: true },
  // Jad H.: 2 claims, 1 opt-in, 1 used
  { member: "jad", perk: "beanCookie", daysAgo: 13, optIn: false },
  {
    member: "jad",
    perk: "linas15",
    daysAgo: 1,
    optIn: true,
    used: { daysAgo: 1, orderTotalCents: 9_500 },
  },
  // Nour S.: 5 claims, 4 opt-ins, 2 used
  {
    member: "nour",
    perk: "atelier10",
    daysAgo: 22,
    optIn: true,
    used: { daysAgo: 20, orderTotalCents: 6_500 },
  },
  { member: "nour", perk: "linas15", daysAgo: 21, optIn: false },
  {
    member: "nour",
    perk: "sole10",
    daysAgo: 20,
    optIn: true,
    used: { daysAgo: 18, orderTotalCents: 8_000 },
  },
  { member: "nour", perk: "beanCookie", daysAgo: 20, hoursBack: 6, optIn: true },
  { member: "nour", perk: "pulseClass", daysAgo: 19, optIn: true },
  // Karim A.: 1 claim, flagged by the store as a duplicate (open)
  {
    member: "karim",
    perk: "pulseClass",
    daysAgo: 4,
    hoursBack: 5,
    optIn: true,
    dispute: { reason: "DUPLICATE", daysAgo: 3 },
  },
  // Rita M.: 3 claims, 2 opt-ins, none used; Lina's Closet flagged her (open)
  { member: "rita", perk: "atelier10", daysAgo: 41, optIn: false },
  { member: "rita", perk: "sole10", daysAgo: 33, optIn: true },
  {
    member: "rita",
    perk: "linas15",
    daysAgo: 6,
    optIn: true,
    dispute: { reason: "NO_REPLY", daysAgo: 1 },
  },
  // Elie F.: 2 claims; Lina's Closet flagged a wrong number, accepted and refunded
  {
    member: "elie",
    perk: "sole10",
    daysAgo: 48,
    optIn: true,
    used: { daysAgo: 48, orderTotalCents: 11_000 },
  },
  {
    member: "elie",
    perk: "linas15",
    daysAgo: 15,
    optIn: true,
    dispute: {
      reason: "WRONG_NUMBER",
      daysAgo: 13,
      note: "WhatsApp check failed",
      accepted: { daysAgo: 3 },
    },
  },
];

type CreditSeed = {
  store: string;
  type: Extract<LedgerType, "TOPUP" | "BONUS" | "FOUNDING" | "ADJUSTMENT">;
  amountCents: number;
  daysAgo: number;
  note: string;
  topup?: { reference: string; method: string; packPayCents: number; packCreditCents: number };
};

// Credit lines. Lina's Closet follows the canvas balance history (boards F and M).
const CREDITS: CreditSeed[] = [
  {
    store: "linas",
    type: "FOUNDING",
    amountCents: 3_000,
    daysAgo: 52,
    note: "Founding credit · 20 leads",
  },
  {
    store: "linas",
    type: "TOPUP",
    amountCents: 10_000,
    daysAgo: 7,
    note: "Whish · ST-LC4821",
    topup: {
      reference: "ST-LC4821",
      method: "WHISH",
      packPayCents: 10_000,
      packCreditCents: 11_000,
    },
  },
  { store: "linas", type: "BONUS", amountCents: 1_000, daysAgo: 7, note: "$100 pack bonus" },
  {
    store: "atelier",
    type: "TOPUP",
    amountCents: 25_000,
    daysAgo: 64,
    note: "Bank transfer · ST-AN3307",
    topup: {
      reference: "ST-AN3307",
      method: "BANK",
      packPayCents: 25_000,
      packCreditCents: 29_000,
    },
  },
  { store: "atelier", type: "BONUS", amountCents: 4_000, daysAgo: 64, note: "$250 pack bonus" },
  {
    store: "bean",
    type: "FOUNDING",
    amountCents: 1_000,
    daysAgo: 47,
    note: "Founding credit · 20 leads",
  },
  {
    store: "pulse",
    type: "TOPUP",
    amountCents: 10_000,
    daysAgo: 34,
    note: "Cash pick-up · ST-PF2214",
    topup: {
      reference: "ST-PF2214",
      method: "CASH",
      packPayCents: 10_000,
      packCreditCents: 11_000,
    },
  },
  { store: "pulse", type: "BONUS", amountCents: 1_000, daysAgo: 34, note: "$100 pack bonus" },
  {
    store: "rosa",
    type: "FOUNDING",
    amountCents: 3_000,
    daysAgo: 1,
    note: "Founding credit · 20 leads",
  },
  {
    store: "sole",
    type: "FOUNDING",
    amountCents: 3_000,
    daysAgo: 56,
    note: "Founding credit · 20 leads",
  },
  {
    store: "sole",
    type: "TOPUP",
    amountCents: 5_000,
    daysAgo: 30,
    note: "Whish · ST-SS1840",
    topup: { reference: "ST-SS1840", method: "WHISH", packPayCents: 5_000, packCreditCents: 5_000 },
  },
  {
    store: "kitchen",
    type: "FOUNDING",
    amountCents: 1_000,
    daysAgo: 41,
    note: "Founding credit · 20 leads",
  },
];

// Bean Corner is paused for balance on the canvas ($0). Its other 19 founding
// leads went to people outside the sample data, so one labelled line stands in.
const BEAN_STAND_IN = {
  store: "bean",
  amountCents: -950,
  daysAgo: 8,
  note: "Seed only: stands in for 19 earlier leads that are not part of the sample data",
};

// Payments waiting for confirmation (board I · Payments).
const REPORTED_TOPUPS = [
  {
    store: "rosa",
    reference: "ST-RB2290",
    method: "OMT",
    packPayCents: 5_000,
    packCreditCents: 5_000,
    daysAgo: 0,
    hoursBack: 4,
  },
  {
    store: "bean",
    reference: "ST-BC1175",
    method: "BANK",
    packPayCents: 25_000,
    packCreditCents: 29_000,
    daysAgo: 1,
  },
  {
    store: "pulse",
    reference: "ST-PF6603",
    method: "CASH",
    packPayCents: 10_000,
    packCreditCents: 11_000,
    daysAgo: 2,
  },
];

// ─── Run ──────────────────────────────────────────────────────────────────────

async function assertSafeToWipe() {
  const users = await db.user.findMany({ select: { phone: true } });
  const real = users.filter((u) => !isTestPhone(u.phone));
  if (real.length > 0) {
    throw new Error(
      `Refusing to seed: ${real.length} user(s) have real phone numbers. ` +
        "The seed wipes the database and only runs on databases that hold seed data alone.",
    );
  }
}

async function wipe() {
  const tables = [
    "AuditLog",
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
    "Store",
    "Category",
    "Partner",
    "Session",
    "PhoneVerification",
    "User",
    "Setting",
  ];
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
}

async function main() {
  await assertSafeToWipe();
  await wipe();

  // Settings
  for (const [key, value] of Object.entries(settingDefaults)) {
    await db.setting.create({ data: { key, value } });
  }

  // Admin (Raoul). Test number; give your real number the ADMIN role with `npm run admin:grant` (see README).
  const admin = await db.user.create({
    data: {
      phone: testPhone("+961 70 000 001"),
      name: "Raoul",
      roles: ["ADMIN"],
      verifiedAt: ago(70),
      createdAt: ago(70),
    },
  });

  // Viewer: read-only admin (lib/auth/guards.ts), e.g. for a stats bot's own WhatsApp number.
  await db.user.create({
    data: {
      phone: testPhone("+961 70 000 009"),
      name: "Stats bot",
      roles: ["VIEWER"],
      verifiedAt: ago(10),
      createdAt: ago(10),
    },
  });

  // Categories
  const categoryIds = {} as Record<CategoryKey, { id: string; price: number }>;
  for (const c of CATEGORIES) {
    const row = await db.category.create({
      data: { name: c.name, leadPriceCents: c.leadPriceCents },
    });
    categoryIds[c.key] = { id: row.id, price: c.leadPriceCents };
  }

  // Partners: two approved (spec), two applications waiting (board K)
  const beirutDealsUser = await db.user.create({
    data: {
      phone: testPhone("+961 70 200 001"),
      name: "Beirut Deals",
      roles: ["PARTNER"],
      verifiedAt: ago(60),
      createdAt: ago(60),
    },
  });
  const beirutDeals = await db.partner.create({
    data: {
      userId: beirutDealsUser.id,
      type: "CREATOR",
      displayName: "@beirutdeals.lb",
      code: "BEIRUTDEALS",
      link: "https://instagram.com/beirutdeals.lb",
      audience: "50,000–250,000",
      status: "APPROVED",
      payoutInfo: "Whish",
      createdAt: ago(60),
    },
  });
  const cedarUser = await db.user.create({
    data: {
      phone: testPhone("+961 70 200 002"),
      name: "Cedar Growth Agency",
      roles: ["PARTNER"],
      verifiedAt: ago(60),
      createdAt: ago(60),
    },
  });
  const cedar = await db.partner.create({
    data: {
      userId: cedarUser.id,
      type: "STORE_INTRODUCER",
      displayName: "Cedar Growth Agency",
      code: "CEDARGROWTH",
      link: "https://cedargrowth.example",
      audience: "Under 5,000",
      shareBps: settingDefaults.introducerShareBps,
      status: "APPROVED",
      createdAt: ago(60),
    },
  });
  await db.partner.createMany({
    data: [
      {
        type: "CREATOR",
        displayName: "Hadi K.",
        link: "@hadi.eats",
        audience: "5,000–50,000",
        status: "APPLIED",
        createdAt: ago(1),
      },
      {
        type: "CREATOR",
        displayName: "Campus Saver",
        link: "@campussaver",
        audience: "50,000–250,000",
        status: "APPLIED",
        createdAt: ago(0, 6),
      },
    ],
  });
  const partnerIds = { BEIRUTDEALS: beirutDeals.id, CEDARGROWTH: cedar.id };

  // Stores, owners, profiles
  const stores = {} as Record<string, { id: string; name: string; price: number }>;
  for (const s of STORES) {
    const owner = await db.user.create({
      data: {
        phone: s.owner.phone,
        name: s.owner.name,
        email: s.owner.email,
        roles: ["STORE_OWNER" as Role],
        verifiedAt: ago(s.createdDaysAgo),
        createdAt: ago(s.createdDaysAgo),
      },
    });
    const cat = categoryIds[s.category];
    const live = s.status === "LIVE" || s.status === "PAUSED" || s.status === "SUSPENDED";
    const store = await db.store.create({
      data: {
        slug: s.slug,
        name: s.name,
        categoryId: cat.id,
        sellType: s.sellType,
        status: s.status,
        pauseReason: s.pauseReason ?? null,
        leadPriceCents: cat.price,
        monthlyCapCents: s.monthlyCapCents,
        invoiceEmail: s.owner.email,
        introducerId: s.introducer ? partnerIds[s.introducer] : null,
        internalNotes: s.internalNotes,
        liveAt: s.liveDaysAgo !== undefined ? ago(s.liveDaysAgo) : null,
        createdAt: ago(s.createdDaysAgo),
        users: { create: { userId: owner.id, role: "STORE_OWNER" } },
        profile: {
          create: {
            about: s.about,
            area: s.area,
            instagram: s.instagram,
            website: s.website,
            hours: s.hours,
            address: s.address,
            whatsapp: s.owner.phone,
            reviewStatus: live ? "APPROVED" : s.status === "IN_REVIEW" ? "WAITING" : "DRAFT",
          },
        },
      },
    });
    stores[s.key] = { id: store.id, name: s.name, price: cat.price };
  }

  // Perks
  const perks = {} as Record<string, { id: string; storeKey: string; codeValidDays: number }>;
  for (const p of PERKS) {
    const row = await db.perk.create({
      data: {
        storeId: stores[p.store].id,
        type: p.type,
        value: p.value,
        title: p.title,
        validWhere: p.validWhere,
        status: p.status,
        codeValidDays: p.codeValidDays ?? 30,
        minSpendCents: p.minSpendCents,
        terms: p.terms,
        createdAt: ago(p.createdDaysAgo, 8),
      },
    });
    perks[p.key] = { id: row.id, storeKey: p.store, codeValidDays: p.codeValidDays ?? 30 };
  }

  // Members, Loop consents
  const members = {} as Record<string, { id: string }>;
  for (const m of MEMBERS) {
    const joined = ago(m.joinedDaysAgo, 10);
    const user = await db.user.create({
      data: {
        phone: m.phone,
        name: m.name,
        roles: ["MEMBER"],
        verifiedAt: joined,
        createdAt: joined,
      },
    });
    const firstClaim = CLAIMS.filter((c) => c.member === m.key).sort(
      (a, b) => b.daysAgo - a.daysAgo,
    )[0];
    const member = await db.member.create({
      data: {
        userId: user.id,
        memberNo: m.memberNo,
        inviteCode: m.inviteCode,
        area: m.area,
        ageBand: m.ageBand,
        interests: m.interests,
        sourceType: m.sourceType,
        sourceCode: m.sourceCode,
        partnerId: m.partner ? partnerIds[m.partner] : null,
        referrerId: m.referrer ? members[m.referrer].id : null,
        activatedAt: firstClaim ? ago(firstClaim.daysAgo, firstClaim.hoursBack) : null,
        joinedAt: joined,
      },
    });
    members[m.key] = { id: member.id };
    const consents: {
      scope: ConsentScope;
      wording: string;
      wordingVer: string;
      withdrawnAt?: Date;
    }[] = [
      {
        scope: "LOOP_GENERAL",
        wording: WORDING.LOOP_GENERAL.text,
        wordingVer: WORDING.LOOP_GENERAL.ver,
      },
    ];
    if (m.alerts !== "OFF") {
      consents.push({
        scope: "WHATSAPP_ALERTS",
        wording: WORDING.WHATSAPP_ALERTS.text,
        wordingVer: WORDING.WHATSAPP_ALERTS.ver,
        withdrawnAt: m.alerts === "STOPPED" ? ago(10) : undefined,
      });
    }
    await db.consent.createMany({
      data: consents.map((c) => ({ ...c, memberId: member.id, givenAt: joined })),
    });
  }

  // Claims, store consents, leads. Ledger lines are collected and written per store
  // in time order below, so the cash/bonus split follows rule 3 (bonus spent last).
  type Event =
    | {
        kind: "credit";
        at: Date;
        credit: CreditSeed | (typeof BEAN_STAND_IN & { type: "ADJUSTMENT" });
      }
    | {
        kind: "charge";
        at: Date;
        leadId: string;
        price: number;
        disputeOpen: boolean;
        decidedAt?: Date;
      }
    | { kind: "refund"; at: Date; leadId: string };
  const events: Record<string, Event[]> = Object.fromEntries(
    Object.keys(stores).map((k) => [k, []]),
  );

  let codeSeq = 0;
  for (const c of CLAIMS) {
    const perk = perks[c.perk];
    const store = stores[perk.storeKey];
    const at = ago(c.daysAgo, c.hoursBack);
    const expiresAt = addDays(at, perk.codeValidDays);
    const status = c.used ? "USED" : expiresAt < NOW ? "EXPIRED" : "ISSUED";
    const claim = await db.claim.create({
      data: {
        code: seedCode(codeSeq++),
        memberId: members[c.member].id,
        perkId: perk.id,
        storeId: store.id,
        optedIn: c.optIn,
        status,
        expiresAt,
        createdAt: at,
        usedAt: c.used ? ago(c.used.daysAgo, (c.hoursBack ?? 2) - 1) : null,
        orderTotalCents: c.used?.orderTotalCents ?? null,
      },
    });
    if (!c.optIn) continue;

    await db.consent.create({
      data: {
        memberId: members[c.member].id,
        scope: "STORE_CONTACT",
        storeId: store.id,
        givenAt: at,
        wording: WORDING.STORE_CONTACT.text(store.name),
        wordingVer: WORDING.STORE_CONTACT.ver,
      },
    });
    const lead = await db.lead.create({
      data: {
        claimId: claim.id,
        storeId: store.id,
        memberId: members[c.member].id,
        priceCents: store.price,
        createdAt: at,
      },
    });
    const decidedAt = c.dispute?.accepted ? ago(c.dispute.accepted.daysAgo) : undefined;
    events[perk.storeKey].push({
      kind: "charge",
      at,
      leadId: lead.id,
      price: store.price,
      disputeOpen: !!c.dispute && !c.dispute.accepted,
      decidedAt,
    });
    if (c.dispute) {
      await db.dispute.create({
        data: {
          leadId: lead.id,
          reason: c.dispute.reason,
          note: c.dispute.note,
          createdAt: ago(c.dispute.daysAgo),
          status: c.dispute.accepted ? "ACCEPTED" : "OPEN",
          decidedById: c.dispute.accepted ? admin.id : null,
          decidedAt: decidedAt ?? null,
        },
      });
      if (decidedAt) events[perk.storeKey].push({ kind: "refund", at: decidedAt, leadId: lead.id });
    }
  }

  for (const credit of CREDITS)
    events[credit.store].push({ kind: "credit", at: ago(credit.daysAgo, 3), credit });
  events.bean.push({
    kind: "credit",
    at: ago(BEAN_STAND_IN.daysAgo),
    credit: { ...BEAN_STAND_IN, type: "ADJUSTMENT" },
  });

  // Write ledger per store in time order
  for (const [storeKey, list] of Object.entries(events)) {
    const storeId = stores[storeKey].id;
    let cash = 0;
    let bonus = 0;
    const chargeSplit = new Map<string, { cash: number; bonus: number }>();
    list.sort((a, b) => a.at.getTime() - b.at.getTime());

    for (const e of list) {
      if (e.kind === "credit") {
        const c = e.credit;
        let topupId: string | null = null;
        if ("topup" in c && c.topup) {
          const t = await db.topupRequest.create({
            data: {
              storeId,
              reference: c.topup.reference,
              packPayCents: c.topup.packPayCents,
              packCreditCents: c.topup.packCreditCents,
              method: c.topup.method,
              status: "CONFIRMED",
              confirmedById: admin.id,
              createdAt: addDays(e.at, -0.1),
              confirmedAt: e.at,
            },
          });
          topupId = t.id;
          lastTopupId[storeKey] = t.id;
        } else if (c.type === "BONUS") {
          topupId = lastTopupId[storeKey]; // bonus belongs to the top-up just confirmed
        }
        const isCash = c.type === "TOPUP";
        // A negative ADJUSTMENT here only ever removes bonus credit (Bean Corner stand-in).
        if (isCash) cash += c.amountCents;
        else bonus += c.amountCents;
        await db.ledgerEntry.create({
          data: {
            storeId,
            type: c.type,
            amountCents: c.amountCents,
            cashCents: isCash ? c.amountCents : 0,
            status: "FINAL",
            topupId,
            note: c.note,
            finalAt: e.at,
            createdAt: e.at,
            createdById: c.type === "TOPUP" ? null : admin.id,
          },
        });
      } else if (e.kind === "charge") {
        if (cash + bonus < e.price)
          throw new Error(`Seed error: ${storeKey} cannot pay for a lead on ${e.at.toISOString()}`);
        const cashPart = Math.min(e.price, cash);
        const bonusPart = e.price - cashPart;
        cash -= cashPart;
        bonus -= bonusPart;
        chargeSplit.set(e.leadId, { cash: cashPart, bonus: bonusPart });
        // Rule 8: PENDING for 7 days, and for as long as a dispute is open.
        const pendingUntil = addDays(e.at, PENDING_DAYS);
        const finalAt = e.decidedAt && e.decidedAt > pendingUntil ? e.decidedAt : pendingUntil;
        const status: LedgerStatus = e.disputeOpen || finalAt > NOW ? "PENDING" : "FINAL";
        await db.ledgerEntry.create({
          data: {
            storeId,
            type: "LEAD_CHARGE",
            amountCents: -e.price,
            cashCents: -cashPart,
            bonusCents: -bonusPart,
            status,
            leadId: e.leadId,
            finalAt: status === "FINAL" ? finalAt : null,
            createdAt: e.at,
          },
        });
      } else {
        const split = chargeSplit.get(e.leadId)!;
        cash += split.cash;
        bonus += split.bonus;
        await db.ledgerEntry.create({
          data: {
            storeId,
            type: "REFUND",
            amountCents: split.cash + split.bonus,
            cashCents: split.cash,
            bonusCents: split.bonus,
            status: "FINAL",
            leadId: e.leadId,
            note: "Flagged lead accepted",
            finalAt: e.at,
            createdAt: e.at,
            createdById: admin.id,
          },
        });
      }
    }
  }

  // Payments waiting for confirmation
  for (const t of REPORTED_TOPUPS) {
    await db.topupRequest.create({
      data: {
        storeId: stores[t.store].id,
        reference: t.reference,
        method: t.method,
        packPayCents: t.packPayCents,
        packCreditCents: t.packCreditCents,
        status: "REPORTED",
        createdAt: ago(t.daysAgo, t.hoursBack),
      },
    });
  }

  // Review queue (board H) and review history (board M)
  const beanCover = await db.storePhoto.create({
    data: {
      storeId: stores.bean.id,
      kind: "COVER",
      url: "/brand/logo-on-emerald.svg",
      reviewStatus: "WAITING",
    },
  });
  const linasCover = await db.storePhoto.create({
    data: {
      storeId: stores.linas.id,
      kind: "COVER",
      url: "/brand/logo-on-emerald.svg",
      reviewStatus: "APPROVED",
    },
  });
  await db.reviewItem.createMany({
    data: [
      { kind: "STORE", refId: stores.rosa.id, status: "WAITING", createdAt: ago(0, 3) },
      { kind: "PERK", refId: perks.rosa20.id, status: "WAITING", createdAt: ago(0, 3) },
      { kind: "PERK", refId: perks.linasTote.id, status: "WAITING", createdAt: ago(0, 5) },
      { kind: "PHOTO", refId: beanCover.id, status: "WAITING", createdAt: ago(1) },
      {
        kind: "STORE",
        refId: stores.linas.id,
        status: "APPROVED",
        decidedById: admin.id,
        decidedAt: ago(51),
        createdAt: ago(52),
      },
      {
        kind: "PERK",
        refId: perks.linas15.id,
        status: "APPROVED",
        decidedById: admin.id,
        decidedAt: ago(51),
        createdAt: ago(52),
      },
      {
        kind: "PHOTO",
        refId: linasCover.id,
        status: "APPROVED",
        decidedById: admin.id,
        decidedAt: ago(25),
        createdAt: ago(26),
      },
    ],
  });

  // Audit trail for the admin actions above
  await db.auditLog.createMany({
    data: [
      {
        actorId: admin.id,
        action: "store.approve",
        target: `store:${stores.linas.id}`,
        createdAt: ago(51),
      },
      {
        actorId: admin.id,
        action: "topup.confirm",
        target: "topup:ST-LC4821",
        createdAt: ago(7, 3),
      },
      {
        actorId: admin.id,
        action: "store.suspend",
        target: `store:${stores.kitchen.id}`,
        data: { reason: "Bulk messages reported" },
        createdAt: ago(9),
      },
      {
        actorId: admin.id,
        action: "dispute.accept",
        target: "lead:elie@linas-closet",
        createdAt: ago(3),
      },
    ],
  });

  await printSummary();
}

const lastTopupId: Record<string, string> = {};

// Claim codes follow rule 2's alphabet; seed codes are fixed so screens are predictable.
function seedCode(n: number) {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  let x = 7_000 + n * 7_919;
  let out = "";
  for (let i = 0; i < 4; i++) {
    out += alphabet[x % alphabet.length];
    x = Math.floor(x / alphabet.length);
  }
  return `LOOP-${out}`;
}

async function printSummary() {
  const counts = {
    users: await db.user.count(),
    stores: await db.store.count(),
    perks: await db.perk.count(),
    members: await db.member.count(),
    claims: await db.claim.count(),
    leads: await db.lead.count(),
    ledgerEntries: await db.ledgerEntry.count(),
    partners: await db.partner.count(),
  };
  console.log("Seeded:", counts);
  const lina = await db.store.findUniqueOrThrow({ where: { slug: "linas-closet" } });
  const rows = await db.ledgerEntry.findMany({
    where: { storeId: lina.id, status: { not: "VOID" } },
  });
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
  const available = sum((r) => r.amountCents);
  const cashAvail = sum((r) => r.cashCents);
  const pending = -sum((r) => (r.status === "PENDING" ? r.amountCents : 0));
  const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
  console.log(
    `Lina's Closet: available ${usd(available)} (cash ${usd(cashAvail)}, bonus ${usd(available - cashAvail)}), pending charges ${usd(pending)}`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
