import { safeEqual } from "@/lib/auth/secret";
import { isJobName, runJob } from "@/lib/jobs";

// POST /api/jobs/<name> with "Authorization: Bearer <JOBS_SECRET>".
// Called by Railway cron services (see README, "Scheduled jobs").
export async function POST(req: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  const secret = process.env.JOBS_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || secret.length < 16 || !safeEqual(given, secret))
    return Response.json({ code: "FORBIDDEN" }, { status: 403 });
  const { job } = await params;
  if (!isJobName(job)) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  try {
    const result = await runJob(job);
    console.log(`[job] ${job}`, JSON.stringify(result));
    return Response.json({ job, ok: true, result });
  } catch (e) {
    console.error(`[job] ${job} failed`, e);
    return Response.json({ job, ok: false }, { status: 500 });
  }
}
