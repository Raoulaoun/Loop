import { db } from "@/lib/db";

// Error monitoring (milestone 10): server errors are logged to Railway's logs and
// kept in ErrorLog for 30 days, shown on /admin/activity.

/** Next.js control flow (redirect, notFound, dynamic bail-out), not real errors. */
const CONTROL_FLOW =
  /^(NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR_FALLBACK|DYNAMIC_SERVER_USAGE|BAILOUT_TO_CLIENT_SIDE_RENDERING)/;

/** At most this many rows per minute, so an error loop can't fill the database. */
const MAX_PER_MINUTE = 60;

export async function recordError(
  err: unknown,
  request: { path: string; method: string },
  context?: { routePath?: string; routeType?: string },
  now = new Date(),
): Promise<boolean> {
  try {
    const digest =
      typeof err === "object" && err !== null && "digest" in err ? String(err.digest) : null;
    if (digest && CONTROL_FLOW.test(digest)) return false;
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 2000);
    // The query string can hold phone numbers or codes: keep the path only.
    const path = request.path.split("?")[0].slice(0, 500);
    console.error(
      JSON.stringify({ level: "error", message, digest, path, method: request.method, ...context }),
    );
    const recent = await db.errorLog.count({
      where: { createdAt: { gt: new Date(now.getTime() - 60_000) } },
    });
    if (recent >= MAX_PER_MINUTE) return false;
    await db.errorLog.create({
      data: {
        message,
        digest,
        path,
        method: request.method,
        routePath: context?.routePath ?? null,
        routeType: context?.routeType ?? null,
        createdAt: now,
      },
    });
    return true;
  } catch {
    return false; // Monitoring must never break a request.
  }
}
