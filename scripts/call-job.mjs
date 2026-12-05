// Railway cron entry point: `node scripts/call-job.mjs <job-name>`.
// Calls POST $APP_URL/api/jobs/<job-name> with JOBS_SECRET and exits non-zero on failure.
const job = process.argv[2];
const base = process.env.APP_URL;
const secret = process.env.JOBS_SECRET;
if (!job || !base || !secret) {
  console.error("Usage: APP_URL=... JOBS_SECRET=... node scripts/call-job.mjs <job-name>");
  process.exit(2);
}
const res = await fetch(`${base.replace(/\/$/, "")}/api/jobs/${job}`, {
  method: "POST",
  headers: { Authorization: `Bearer ${secret}` },
  signal: AbortSignal.timeout(10 * 60 * 1000),
});
const body = await res.text();
console.log(`${job}: ${res.status} ${body}`);
process.exit(res.ok ? 0 : 1);
