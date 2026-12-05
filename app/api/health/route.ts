import { connection } from "next/server";
import { db } from "@/lib/db";

// GET /api/health — used by Railway's health check after each deploy.
// Returns 200 when the app can reach the database, 503 when it cannot.
// Error details go to the server log only, never into the response.
export async function GET() {
  await connection(); // always run at request time, never prerendered

  const started = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    return Response.json(
      { status: "ok", database: "ok", latencyMs: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("[health] database check failed", error);
    return Response.json(
      { status: "error", database: "unreachable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
