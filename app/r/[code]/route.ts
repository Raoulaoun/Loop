import { type NextRequest, NextResponse } from "next/server";

// /r/CODE → /?ref=CODE, keeping the code for 30 days (rule 11: the link wins).
export function GET(request: NextRequest, { params }: RouteContext<"/r/[code]">) {
  return params.then(({ code }) => {
    const url = new URL("/", request.nextUrl);
    const clean = code
      .replace(/[^A-Za-z0-9]/g, "")
      .slice(0, 20)
      .toUpperCase();
    if (clean.length >= 3) url.searchParams.set("ref", clean);
    const res = NextResponse.redirect(url);
    if (clean.length >= 3)
      res.cookies.set("loop_ref", clean, {
        maxAge: 60 * 60 * 24 * 30,
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
      });
    return res;
  });
}
