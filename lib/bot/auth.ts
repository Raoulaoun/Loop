import { createHash } from "node:crypto";
import { safeEqual } from "@/lib/auth/secret";

// The stats bots' key: BOT_STATS_KEY, sent as "Authorization: Bearer <key>". Only /api/bot/*
// checks it, and those routes only read. The key itself is never logged or stored; the rate
// limiter keys on its SHA-256.

export const BOT_RATE_LIMIT = 60;
export const BOT_RATE_WINDOW_MS = 60 * 60_000;
const MIN_KEY_LENGTH = 24;

// One Railway instance serves the app, so an in-memory window is enough (it starts over on a
// deploy). Requests that fail the key check don't count against it.
const hits = new Map<string, number[]>();

export function resetBotRateLimit() {
  hits.clear();
}

function rateLimit(id: string, now: number) {
  const recent = (hits.get(id) ?? []).filter((t) => t > now - BOT_RATE_WINDOW_MS);
  if (recent.length >= BOT_RATE_LIMIT) {
    hits.set(id, recent);
    return {
      ok: false as const,
      retryAfter: Math.ceil((recent[0] + BOT_RATE_WINDOW_MS - now) / 1000),
    };
  }
  recent.push(now);
  hits.set(id, recent);
  return { ok: true as const, remaining: BOT_RATE_LIMIT - recent.length };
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
  const r = rateLimit(id, now);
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
