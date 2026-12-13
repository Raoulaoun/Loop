import { type NextRequest, NextResponse } from "next/server";

// Keeps attribution signals for sign-up (rule 11):
//  ?ref=CODE        → loop_ref cookie, 30 days (the link wins over a typed code)
//  ?utm_source=...  → loop_utm cookie, 30 days
//  ?src=ig_bio      → loop_src cookie, 30 days, first touch (sign-up source, lib/members/source.ts)
//  loop_device      → random device id, 2 years (blocks self-referrals, counts link visitors)
const THIRTY_DAYS = 60 * 60 * 24 * 30;

export function proxy(request: NextRequest) {
  // A first visit has no device cookie yet: make one and hand it to the page too
  // (x-loop-device), so a click on a shared link is counted from the first visit.
  const device = request.cookies.get("loop_device")?.value ?? crypto.randomUUID();
  const headers = new Headers(request.headers);
  headers.set("x-loop-device", device);
  const res = NextResponse.next({ request: { headers } });
  const url = request.nextUrl;
  const secure = process.env.NODE_ENV === "production";
  const ref = url.searchParams.get("ref");
  if (ref && /^[A-Za-z0-9]{3,20}$/.test(ref)) {
    res.cookies.set("loop_ref", ref.toUpperCase(), {
      maxAge: THIRTY_DAYS,
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
    });
  }
  const utm = url.searchParams.get("utm_source");
  if (utm && /^[\w.-]{1,40}$/.test(utm)) {
    res.cookies.set("loop_utm", utm.toLowerCase(), {
      maxAge: THIRTY_DAYS,
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
    });
  }
  // First touch: a later visit with another src doesn't replace the one already kept.
  const src = url.searchParams.get("src")?.trim().toLowerCase();
  if (src && /^[a-z0-9_.-]{1,100}$/.test(src) && !request.cookies.get("loop_src")) {
    res.cookies.set("loop_src", src, {
      maxAge: THIRTY_DAYS,
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
    });
  }
  if (!request.cookies.get("loop_device")) {
    res.cookies.set("loop_device", device, {
      maxAge: THIRTY_DAYS * 24,
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
    });
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|brand|icon.svg|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)",
  ],
};
