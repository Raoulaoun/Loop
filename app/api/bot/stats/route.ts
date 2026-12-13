import { checkBotKey } from "@/lib/bot/auth";
import { getBotStats, parseStatsQuery } from "@/lib/bot/stats";

// GET /api/bot/stats?from=2026-12-01&to=2026-12-07&group_by=day|week
// "Authorization: Bearer <BOT_STATS_KEY>". Read-only counts for Loop's AI bots, no personal
// data (lib/bot/stats.ts). Only GET is exported, so any other method gets 405.
export async function GET(req: Request) {
  const auth = checkBotKey(req);
  if (!auth.ok) return auth.response;
  const q = parseStatsQuery(new URL(req.url).searchParams);
  if (!q.ok)
    return Response.json(
      { code: "INVALID_INPUT", message: q.message },
      { status: 400, headers: auth.headers },
    );
  return Response.json(await getBotStats(q.query), { headers: auth.headers });
}
