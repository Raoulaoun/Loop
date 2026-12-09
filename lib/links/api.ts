import { NextResponse } from "next/server";
import { isAppError } from "@/lib/errors";
import { campaignUrl, CAMPAIGN_TARGETS, type LinkRow, periodOf, verifyApiKey } from "@/lib/links";

// Helpers for the links API (/api/v1). Keys are made in Admin → Links. The API sees Loop's
// own campaign links in full and only totals for partner, member and shop links: no names.

type Key = NonNullable<Awaited<ReturnType<typeof verifyApiKey>>>;

export function withApiKey<C>(fn: (req: Request, key: Key, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    const key = await verifyApiKey(req.headers.get("authorization"));
    if (!key)
      return NextResponse.json(
        {
          error: "UNAUTHORIZED",
          message: "Send Authorization: Bearer <key>. Keys are made in Loop admin → Links.",
        },
        { status: 401 },
      );
    try {
      return await fn(req, key, ctx);
    } catch (e) {
      if (isAppError(e))
        return NextResponse.json(
          { error: e.code, message: e.message },
          { status: e.code === "NOT_FOUND" ? 404 : 400 },
        );
      console.error("[api/v1]", e);
      return NextResponse.json(
        { error: "UNEXPECTED", message: "Something went wrong." },
        { status: 500 },
      );
    }
  };
}

/** ?days=7|30|90|… (1–365), 0 = all time; default 30. */
export function periodFrom(req: Request) {
  const raw = new URL(req.url).searchParams.get("days");
  const n = raw === null ? 30 : Number(raw);
  const days = Number.isInteger(n) && n >= 0 && n <= 365 ? n : 30;
  return { days, period: periodOf(days) };
}

export const actorOf = (key: Key) => ({ adminId: null, label: `api:${key.name}` });

/** A campaign row as the API shows it. */
export function campaignJson(r: LinkRow) {
  return {
    slug: r.ref,
    name: r.owner,
    url: campaignUrl(r.ref),
    opens: r.target,
    channel: r.channel ?? null,
    archived: !!r.archived,
    created_at: r.createdAt?.toISOString() ?? null,
    clicks: r.clicks,
    unique_visitors: r.visitors,
    signups: r.signups,
    active_members: r.active,
    joined_after_clicking: r.converted,
    paid_leads: r.paidLeads,
    revenue_usd: r.revenueCents / 100,
    conversion_rate: r.conversion === null ? null : Math.round(r.conversion * 1000) / 1000,
  };
}

export const API_HELP = {
  about:
    "Loop links API. Make tracked campaign links (/go/<slug>) and see how they perform. Clicks count from the first click. signups are members who joined through the link (the last campaign clicked within 30 days wins); conversion_rate is joined_after_clicking ÷ unique_visitors, where joined_after_clicking is visitors who clicked and then joined on the same device. Revenue is what stores paid Loop for leads from those members, after refunds.",
  auth: "Authorization: Bearer <key>",
  period: "Add ?days=N (1–365) to any GET; 0 = all time; default 30.",
  endpoints: [
    {
      method: "GET",
      path: "/api/v1/campaigns",
      does: "All campaign links with clicks, sign-ups, leads and revenue.",
    },
    {
      method: "POST",
      path: "/api/v1/campaigns",
      does: "Make a campaign link.",
      body: {
        name: "required, e.g. 'Instagram story Dec 9'",
        slug: "optional, letters/numbers/dashes; made from the name if left out; never reused",
        channel: "optional, e.g. instagram, tiktok, facebook, flyer",
        opens: `optional page the link opens: ${CAMPAIGN_TARGETS.join(", ")} or a store page /s/<store-slug>; default /`,
      },
    },
    {
      method: "GET",
      path: "/api/v1/campaigns/{slug}",
      does: "One campaign with its numbers per day.",
    },
    {
      method: "POST",
      path: "/api/v1/campaigns/{slug}/archive",
      does: "Stop a link: it then opens the home page and stops counting.",
    },
    {
      method: "GET",
      path: "/api/v1/summary",
      does: "Totals per link type (campaign, partner, member, shop) to compare channels.",
    },
  ],
} as const;
