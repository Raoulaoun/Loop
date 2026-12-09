import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { recordClickSafely } from "@/lib/links";
import { visitor } from "@/lib/links/visitor";
import { redirectTo } from "@/lib/redirect";

// /go/<slug>: a Loop campaign link (lib/links). Counts the click, remembers the campaign
// for 30 days (the last campaign clicked is the one recorded at sign-up) and opens its page
// marked as Loop content (utm_source=loop). Unknown or archived links open the home page.
export async function GET(_request: NextRequest, { params }: RouteContext<"/go/[slug]">) {
  const { slug } = await params;
  const campaign = /^[a-z0-9-]{2,40}$/.test(slug)
    ? await db.campaign.findUnique({ where: { slug } })
    : null;
  if (!campaign || campaign.archivedAt) return redirectTo("/");

  const query = new URLSearchParams({ utm_source: "loop", utm_campaign: campaign.slug });
  const res = redirectTo(`${campaign.target}?${query}`);
  res.cookies.set("loop_campaign", campaign.slug, {
    maxAge: 60 * 60 * 24 * 30,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  await recordClickSafely({ kind: "CAMPAIGN", ref: campaign.slug, ...(await visitor()) });
  return res;
}
