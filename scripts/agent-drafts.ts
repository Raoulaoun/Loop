// Runs before each deploy (npm run db:deploy, after the migrations). Agent stores saved as
// drafts before Loop made the owner's account get the account now and move into setting up or
// the review queue (lib/agents/stores.ts). Does nothing when there are none.
// A problem here is logged and skipped: it must never stop a deploy.
import "dotenv/config";
import { adoptAgentDrafts } from "../lib/agents/stores";

async function main() {
  const n = await adoptAgentDrafts();
  if (n) console.log(`agent drafts set up: ${n}`);
}

main()
  .catch((e) => console.error("agent drafts skipped:", e instanceof Error ? e.message : e))
  .finally(() => process.exit(0));
