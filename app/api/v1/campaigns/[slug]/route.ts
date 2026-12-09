import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { linkDaily, linkStats } from "@/lib/links";
import { campaignJson, periodFrom, withApiKey } from "@/lib/links/api";

export const GET = withApiKey(
  async (req, _key, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    const c = await db.campaign.findUnique({ where: { slug } });
    if (!c) throw new AppError("NOT_FOUND", "No campaign link with that slug.");
    const { days, period } = periodFrom(req);
    const [row] = await linkStats(period, { kind: "CAMPAIGN", ref: slug });
    const daily = await linkDaily("CAMPAIGN", slug, period);
    return NextResponse.json({
      days,
      campaign: row
        ? campaignJson(row)
        : campaignJson({
            kind: "CAMPAIGN",
            ref: slug,
            owner: c.name,
            url: "",
            clicks: 0,
            visitors: 0,
            signups: 0,
            active: 0,
            paidLeads: 0,
            revenueCents: 0,
            converted: 0,
            conversion: null,
            channel: c.channel,
            target: c.target,
            archived: !!c.archivedAt,
            createdAt: c.createdAt,
          }),
      daily: daily.map((d) => ({
        day: d.day,
        clicks: d.clicks,
        unique_visitors: d.visitors,
        signups: d.signups,
      })),
    });
  },
);
