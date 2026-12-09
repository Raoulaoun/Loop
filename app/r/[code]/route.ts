import type { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { recordClickSafely } from "@/lib/links";
import { visitor } from "@/lib/links/visitor";
import { redirectTo } from "@/lib/redirect";

// /r/CODE → /?ref=CODE, keeping the code for 30 days (rule 11: the link wins).
// Counts the click for the partner or member whose code it is (lib/links).
export async function GET(_request: NextRequest, { params }: RouteContext<"/r/[code]">) {
  const { code } = await params;
  const clean = code
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 20)
    .toUpperCase();
  const res = redirectTo(clean.length >= 3 ? `/?ref=${clean}` : "/");
  if (clean.length >= 3) {
    res.cookies.set("loop_ref", clean, {
      maxAge: 60 * 60 * 24 * 30,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    const partner = await db.partner.findUnique({ where: { code: clean } });
    const kind =
      partner?.status === "APPROVED"
        ? "PARTNER"
        : (await db.member.findUnique({ where: { inviteCode: clean } }))
          ? "MEMBER"
          : null;
    if (kind) await recordClickSafely({ kind, ref: clean, ...(await visitor()) });
  }
  return res;
}
