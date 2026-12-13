import { checkBotKey } from "@/lib/bot/auth";
import { EXPORT_FILES, isExportFile, latestBotExport } from "@/lib/bot/export";

// GET /api/bot/export/latest?file=stats.csv|members_by_source.csv|stores.csv
// "Authorization: Bearer <BOT_STATS_KEY>". The newest nightly CSV (lib/bot/export.ts). Read-only.
export async function GET(req: Request) {
  const auth = checkBotKey(req);
  if (!auth.ok) return auth.response;
  const file = new URL(req.url).searchParams.get("file");
  if (!isExportFile(file))
    return Response.json(
      { code: "INVALID_INPUT", message: `file must be one of ${EXPORT_FILES.join(", ")}.` },
      { status: 400, headers: auth.headers },
    );
  const row = await latestBotExport(file);
  if (!row)
    return Response.json(
      { code: "NOT_FOUND", message: "No export yet. The first one is written at 02:00 Beirut." },
      { status: 404, headers: auth.headers },
    );
  return new Response(row.content, {
    headers: {
      ...auth.headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "X-Export-Generated-At": row.createdAt.toISOString(),
    },
  });
}
