// A sliding one-window rate limit kept in memory. One Railway instance serves the app, so this
// is enough; it starts over on a deploy. Used by the bot and agent APIs, keyed per API key.

export function rateWindow(limit: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return {
    reset: () => hits.clear(),
    hit(id: string, now = Date.now()) {
      const recent = (hits.get(id) ?? []).filter((t) => t > now - windowMs);
      if (recent.length >= limit) {
        hits.set(id, recent);
        return {
          ok: false as const,
          retryAfter: Math.ceil((recent[0] + windowMs - now) / 1000),
        };
      }
      recent.push(now);
      hits.set(id, recent);
      return { ok: true as const, remaining: limit - recent.length };
    },
  };
}
