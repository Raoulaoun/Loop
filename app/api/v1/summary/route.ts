import { NextResponse } from "next/server";
import { linkStats } from "@/lib/links";
import { periodFrom, withApiKey } from "@/lib/links/api";

// Totals per link type, no names: lets the bot compare its campaigns with partners, invites and shops.
export const GET = withApiKey(async (req) => {
  const { days, period } = periodFrom(req);
  const rows = await linkStats(period);
  const types = ["CAMPAIGN", "PARTNER", "MEMBER", "SHOP"] as const;
  return NextResponse.json({
    days,
    by_type: types.map((t) => {
      const rs = rows.filter((r) => r.kind === t);
      const sum = (f: (r: (typeof rs)[number]) => number) => rs.reduce((a, r) => a + f(r), 0);
      const visitors = sum((r) => r.visitors);
      const signups = sum((r) => r.signups);
      const converted = sum((r) => r.converted);
      return {
        type: t.toLowerCase(),
        links: rs.length,
        clicks: sum((r) => r.clicks),
        unique_visitors: visitors,
        signups,
        joined_after_clicking: converted,
        active_members: sum((r) => r.active),
        paid_leads: sum((r) => r.paidLeads),
        revenue_usd: sum((r) => r.revenueCents) / 100,
        conversion_rate: visitors ? Math.round((converted / visitors) * 1000) / 1000 : null,
      };
    }),
  });
});
