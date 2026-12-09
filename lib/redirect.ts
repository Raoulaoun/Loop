import { NextResponse } from "next/server";

/**
 * Redirect to a path on this site with a relative Location header. Behind Railway's proxy
 * request.nextUrl carries the internal host (localhost:8080), so an absolute URL built from
 * it sends visitors nowhere; a relative one keeps whatever domain they came in on.
 */
export function redirectTo(pathAndQuery: string, status: 302 | 307 = 307) {
  const safe = pathAndQuery.startsWith("/") && !pathAndQuery.startsWith("//") ? pathAndQuery : "/";
  return new NextResponse(null, { status, headers: { Location: safe } });
}
