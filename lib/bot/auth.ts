import { createHash } from "node:crypto";
import { safeEqual } from "@/lib/auth/secret";
import { rateWindow } from "@/lib/rate-window";

// The stats bots' key: BOT_STATS_KEY, sent as "Authorization: Bearer <key>". Only /api/bot/*
// checks it, and those routes only read. The key itself is never logged or stored; the rate
// limiter keys on its SHA-256.

export const BOT_RATE_LIMIT = 60;
export const BOT_RATE_WINDOW_MS = 60 * 60_000;
const MIN_KEY_LENGTH = 24;

const limiter = rateWindow(BOT_RATE_LIMIT, BOT_RATE_WINDOW_MS);

export function resetBotRateLimit() {
  limiter.reset();
}

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/**
 * Check the bearer key and the rate limit. Returns a ready error response, or the headers to
 * send with the answer.
 */
export function checkBotKey(
  req: Request,
  now = Date.now(),
): { ok: false; response: Response } | { ok: true; headers: Record<string, string> } {
  const expected = process.env.BOT_STATS_KEY ?? "";
  const given = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
  if (expected.length < MIN_KEY_LENGTH || !given || !safeEqual(given, expected))
    return {
      ok: false,
      response: json({ code: "UNAUTHORIZED" }, 401, { "WWW-Authenticate": "Bearer" }),
    };
  const id = createHash("sha256").update(given).digest("hex");
  const r = limiter.hit(id, now);
  if (!r.ok)
    return {
      ok: false,
      response: json({ code: "RATE_LIMITED", message: "60 requests per hour." }, 429, {
        "Retry-After": String(r.retryAfter),
      }),
    };
  return {
    ok: true,
    headers: {
      "Cache-Control": "no-store",
      "X-RateLimit-Limit": String(BOT_RATE_LIMIT),
      "X-RateLimit-Remaining": String(r.remaining),
    },
  };
}
