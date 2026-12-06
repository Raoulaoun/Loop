// Used by the launch run-through: finalise today's charges as if a week had passed,
// then work out partner earnings for that month as if it had ended.
// Runs with `npx tsx` against the same DATABASE_URL as the app (a test database).
import "dotenv/config";
import { db } from "@/lib/db";
import { runJob } from "@/lib/jobs";
import { addDays, beirutMonthRange } from "@/lib/time";

async function main() {
  const later = addDays(new Date(), 8);
  const finalised = await runJob("finalise-charges", later);
  // A day into the following month, so "last month" is the one the charges became final in.
  const earnings = await runJob("partner-earnings", addDays(beirutMonthRange(later).end, 1));
  console.log(JSON.stringify({ finalised, earnings }));
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
