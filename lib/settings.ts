import { z } from "zod";
import type { Tx } from "@/lib/tx";

// Keys stored in the Setting table, their shapes and their launch defaults.
// Admins edit these on /admin/settings (milestone 7). Money is in cents,
// shares in basis points (2500 = 25.00%).

const pack = z.object({
  payCents: z.number().int().positive(),
  creditCents: z.number().int().positive(),
});

export const settingSchemas = {
  // Top-up packs a store can buy (business plan: $50→$50, $100→$110, $250→$290).
  topupPacks: z.array(pack),
  // Founding stores start with this many free leads, at their own lead price.
  foundingCreditLeads: z.number().int().nonnegative(),
  // Christmas launch offer: every lead is free from firstDay to lastDay (Beirut days, inclusive).
  christmasWindow: z
    .object({ firstDay: z.iso.date(), lastDay: z.iso.date() })
    .refine((w) => w.firstDay <= w.lastDay, "The last day must be on or after the first day."),
  // Creator partners: share of net member revenue, and for how many months.
  partnerShareBps: z.number().int().min(0).max(10_000),
  partnerMonths: z.number().int().positive(),
  // Store introducers: share of cash top-ups, and for how many months after liveAt.
  introducerShareBps: z.number().int().min(0).max(10_000),
  introducerMonths: z.number().int().positive(),
  // Partner payouts: unpaid shares below this roll over to the next month.
  payoutMinimumCents: z.number().int().nonnegative(),
  payoutHoldDays: z.number().int().nonnegative(),
  // Lead charges stay PENDING (and can be flagged) for this many days.
  pendingDays: z.number().int().positive(),
  // Credit expires this many months after the entry that added it.
  creditExpiryMonths: z.number().int().positive(),
  // A store can have at most this many LIVE perks.
  maxLivePerksPerStore: z.number().int().positive(),
  // What agents check a store against before confirming it (/api/agent/stores). One line each.
  storeQualifications: z.array(z.string().trim().min(1).max(200)).min(1).max(30),
  // Where stores send money, per payment method (shown on the Balance page).
  paymentDetails: z.object({
    WHISH: z.string(),
    OMT: z.string(),
    BANK: z.string(),
    CASH: z.string(),
  }),
} as const;

export type SettingKey = keyof typeof settingSchemas;
export type SettingValue<K extends SettingKey> = z.infer<(typeof settingSchemas)[K]>;

export const settingDefaults: { [K in SettingKey]: SettingValue<K> } = {
  topupPacks: [
    { payCents: 5_000, creditCents: 5_000 },
    { payCents: 10_000, creditCents: 11_000 },
    { payCents: 25_000, creditCents: 29_000 },
  ],
  foundingCreditLeads: 20,
  christmasWindow: { firstDay: "2026-12-07", lastDay: "2026-12-28" },
  partnerShareBps: 2_500,
  partnerMonths: 12,
  introducerShareBps: 1_000, // spec default "10% of cash top-ups for 12 months"; open decision
  introducerMonths: 12,
  payoutMinimumCents: 2_500,
  payoutHoldDays: 30,
  pendingDays: 7,
  creditExpiryMonths: 12,
  maxLivePerksPerStore: 3,
  storeQualifications: [
    "A real, active business that sells to customers in Lebanon",
    "Its Instagram or website shows recent posts and real products",
    "No replica, counterfeit, 'first copy', 'mirror' or 'AAA quality' wording anywhere",
    "The offer matches the Standard store offer: a real discount or free item for Loop members only",
    "The offer text is clear: what members get, any minimum spend, where it works",
    "The logo is clear and is the store's own",
    "The category fits what the store sells",
    "The store agreed to be listed, with the date it agreed",
  ],
  paymentDetails: {
    WHISH: "Send to Loop's Whish number. Ask us on WhatsApp for it.",
    OMT: "Send by OMT to Loop. Ask us on WhatsApp for the name.",
    BANK: "Transfer to Loop's bank account. Ask us on WhatsApp for the details.",
    CASH: "We collect cash in Beirut. Message us on WhatsApp to arrange.",
  },
};

type Reader = Pick<Tx, "setting">;

/** Read a setting, falling back to its default when missing or malformed. */
export async function getSetting<K extends SettingKey>(
  client: Reader,
  key: K,
): Promise<SettingValue<K>> {
  const row = await client.setting.findUnique({ where: { key } });
  if (!row) return settingDefaults[key];
  const parsed = settingSchemas[key].safeParse(row.value);
  return parsed.success ? (parsed.data as SettingValue<K>) : settingDefaults[key];
}

/** All settings at once, with defaults filled in. */
export async function getAllSettings(
  client: Reader,
): Promise<{ [K in SettingKey]: SettingValue<K> }> {
  const rows = await client.setting.findMany();
  const out = { ...settingDefaults } as { [K in SettingKey]: SettingValue<K> };
  for (const row of rows) {
    const key = row.key as SettingKey;
    if (!(key in settingSchemas)) continue;
    const parsed = settingSchemas[key].safeParse(row.value);
    if (parsed.success) (out as Record<string, unknown>)[key] = parsed.data;
  }
  return out;
}
