import { NextResponse } from "next/server";
import { archiveCampaign } from "@/lib/links";
import { actorOf, withApiKey } from "@/lib/links/api";

export const POST = withApiKey(
  async (_req, key, { params }: { params: Promise<{ slug: string }> }) => {
    const { slug } = await params;
    const c = await archiveCampaign(slug, actorOf(key));
    return NextResponse.json({ slug: c.slug, archived: true });
  },
);
