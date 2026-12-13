// Railway cron entry point. Needs APP_URL and JOBS_SECRET.
//
//   node scripts/call-job.mjs due          run every job due this hour (schedule below)
//   node scripts/call-job.mjs <job-name>   run one job now
//
// Railway cron runs in UTC and Beirut moves between UTC+2 and UTC+3, so one cron
// service runs `due` hourly (at minute 5) and this script reads the Beirut clock.
// Every job is safe to run twice, so a retry or a manual run does no harm.

/** The spec's "Scheduled jobs" table, in Asia/Beirut time. */
const SCHEDULE = [
  { job: "finalise-charges", when: () => true },
  { job: "low-balance-alerts", when: () => true },
  { job: "christmas", when: () => true },
  // 1st of month: every hour of the day, so it runs soon after midnight Beirut.
  { job: "budget-reset", when: (t) => t.day === 1 },
  { job: "expire-claims", when: (t) => t.hour === 2 },
  { job: "end-perks", when: (t) => t.hour === 2 },
  { job: "bot-export", when: (t) => t.hour === 2 },
  { job: "cleanup", when: (t) => t.hour === 3 },
  { job: "partner-earnings", when: (t) => t.day === 2 && t.hour === 3 },
  { job: "credit-expiry", when: (t) => t.day === 1 && t.hour === 4 },
];

function beirutNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Beirut",
      day: "numeric",
      hour: "numeric",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, Number(p.value)]),
  );
  return { day: parts.day, hour: parts.hour };
}

const arg = process.argv[2];
const base = process.env.APP_URL;
const secret = process.env.JOBS_SECRET;
if (!arg || !base || !secret) {
  console.error("Usage: APP_URL=... JOBS_SECRET=... node scripts/call-job.mjs <due|job-name>");
  process.exit(2);
}

async function call(job) {
  try {
    const res = await fetch(`${base.replace(/\/$/, "")}/api/jobs/${job}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
    console.log(`${job}: ${res.status} ${await res.text()}`);
    return res.ok;
  } catch (err) {
    console.error(`${job}: ${err instanceof Error ? err.message : err}`);
    return false;
  }
}

const t = beirutNow();
const jobs = arg === "due" ? SCHEDULE.filter((s) => s.when(t)).map((s) => s.job) : [arg];
if (arg === "due") console.log(`Beirut day ${t.day}, hour ${t.hour}: ${jobs.join(", ")}`);
let ok = true;
// One after another: later jobs (alerts) should see what earlier ones (finalising) did.
for (const job of jobs) ok = (await call(job)) && ok;
process.exit(ok ? 0 : 1);
