// Runs before each deploy (npm run db:deploy, after the migrations). When BOT_VIEWER_LOGIN and
// BOT_VIEWER_PASSWORD_HASH are set and that username doesn't exist yet, creates the bot viewer
// (lib/admin/viewers.ts). Does nothing otherwise, and never changes an existing account.
// Only a hash is ever in the environment; make one with: npm run viewer:hash
//
// A problem here is logged and skipped: it must never stop a deploy.
import "dotenv/config";
import { bootstrapBotViewer } from "../lib/admin/viewers";

async function main() {
  const login = process.env.BOT_VIEWER_LOGIN;
  const hash = process.env.BOT_VIEWER_PASSWORD_HASH;
  if (!login || !hash) return;
  const r = await bootstrapBotViewer(login, hash, process.env.BOT_VIEWER_NAME || "Stats bot");
  console.log(
    r.created ? `bot viewer "${login}" created` : `bot viewer "${login}" already exists, unchanged`,
  );
}

main()
  .catch((e) => console.error("bot viewer setup skipped:", e instanceof Error ? e.message : e))
  .finally(() => process.exit(0));
