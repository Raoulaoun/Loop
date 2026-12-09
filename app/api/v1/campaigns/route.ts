import { NextResponse } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { createCampaign, linkStats } from "@/lib/links";
import { actorOf, campaignJson, periodFrom, withApiKey } from "@/lib/links/api";

export const GET = withApiKey(async (req) => {
  const { days, period } = periodFrom(req);
  const rows = await linkStats(period, { kind: "CAMPAIGN" });
  return NextResponse.json({ days, campaigns: rows.map(campaignJson) });
});

const body = z.object({
  name: z.string().max(80),
  slug: z.string().max(60).nullish(),
  channel: z.string().max(30).nullish(),
  opens: z.string().max(80).nullish(),
});

export const POST = withApiKey(async (req, key) => {
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    throw new AppError("INVALID_INPUT", "Send JSON: { name, slug?, channel?, opens? }.");
  const c = await createCampaign({ ...parsed.data, target: parsed.data.opens }, actorOf(key));
  const [row] = await linkStats(
    { from: new Date(0), to: new Date() },
    { kind: "CAMPAIGN", ref: c.slug },
  );
  return NextResponse.json({ campaign: campaignJson(row) }, { status: 201 });
});
