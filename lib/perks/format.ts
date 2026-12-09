import type { Perk } from "@/lib/generated/prisma/client";
import { usd } from "@/lib/money";

/** The badge members see: "15% off", "$10 off", "Free coffee". */
export function perkBadge(perk: Pick<Perk, "type" | "value">): string {
  if (perk.type === "PERCENT_OFF") return `${perk.value}% off`;
  if (perk.type === "AMOUNT_OFF") return `$${perk.value} off`;
  return perk.value;
}

/** Badge for cards: free items say "Free" (their name is already the title). */
export function shortBadge(perk: Pick<Perk, "type" | "value">): string {
  return perk.type === "FREE_ITEM" ? "Free" : perkBadge(perk);
}

/** The display line: the store's title, or the badge plus minimum spend. */
export function perkTitle(perk: Pick<Perk, "type" | "value" | "title" | "minSpendCents">): string {
  if (perk.title) return perk.title;
  const badge = perkBadge(perk);
  return perk.minSpendCents ? `${badge} over ${usd(perk.minSpendCents, { compact: true })}` : badge;
}

export const VALID_WHERE_TEXT = {
  ONLINE: "Online",
  IN_STORE: "In store",
  BOTH: "Online and in store",
} as const;

/** "How to use your code here", from how the store sells. */
export function howToUse(sellType: "ONLINE" | "SOCIAL" | "PHYSICAL" | null): string {
  if (!sellType) return "Show or send your Loop code when you buy.";
  if (sellType === "ONLINE") return "Order on their website and enter your Loop code at checkout.";
  if (sellType === "SOCIAL")
    return "Send your Loop code with your order in their Instagram or WhatsApp DMs.";
  return "Show your Loop code or card at the till before you pay.";
}

/** Area as typed by the store, tidied for display: "Beirut,Lebanon" → "Beirut, Lebanon". */
export function areaText<T extends string | null | undefined>(area: T): T {
  return (area ? area.replace(/\s*,\s*/g, ", ").trim() : area) as T;
}
