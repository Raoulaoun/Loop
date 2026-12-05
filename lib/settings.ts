import { z } from "zod";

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
  partnerShareBps: 2_500,
  partnerMonths: 12,
  introducerShareBps: 1_000, // spec default "10% of cash top-ups for 12 months"; open decision
  introducerMonths: 12,
  payoutMinimumCents: 2_500,
  payoutHoldDays: 30,
  pendingDays: 7,
  creditExpiryMonths: 12,
  maxLivePerksPerStore: 3,
};
