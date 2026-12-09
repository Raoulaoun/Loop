import type { LinkKind } from "@/lib/generated/prisma/client";

export const PERIODS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 0, label: "All time" },
];
export const KIND_LABEL: Record<LinkKind, string> = {
  CAMPAIGN: "Campaign",
  PARTNER: "Partner",
  MEMBER: "Member invite",
  SHOP: "Shop",
};
export const pctText = (x: number | null) =>
  x === null ? "–" : `${(x * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
