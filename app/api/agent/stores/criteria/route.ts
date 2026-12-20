import { withAgentKey } from "@/lib/agents/auth";
import { agentCriteria } from "@/lib/agents/stores";

// GET /api/agent/stores/criteria: the qualification checklist (Admin → Settings) and categories.
export const GET = withAgentKey(async () => ({
  status: 200,
  body: await agentCriteria(),
  log: { outcome: "ok" },
}));
