import { type NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { recordClickSafely } from "@/lib/links";
import { visitor } from "@/lib/links/visitor";

// /go/<slug>: a Loop campaign link (lib/links). Counts the click, remembers the campaign
// for 30 days (the last campaign clicked is the one recorded at sign-up) and opens its page
// marked as Loop content (utm_source=loop). Unknown or archived links open the home page.
export async function GET(request: NextRequest, { params }: RouteContext<"/go/[slug]">) {
  const { slug } = await params;
  const campaign = /^[a-z0-9-]{2,40}$/.test(slug)
    ? await db.campaign.findUnique({ where: { slug } })
    : null;
  if (!campaign || campaign.archivedAt) return NextResponse.redirect(new URL("/", request.nextUrl));

  const url = new URL(campaign.target, request.nextUrl);
  url.searchParams.set("utm_source", "loop");
  url.searchParams.set("utm_campaign", campaign.slug);
  const res = NextResponse.redirect(url);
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
