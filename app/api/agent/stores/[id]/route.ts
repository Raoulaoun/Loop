import { withAgentKey } from "@/lib/agents/auth";
import { agentGetStore } from "@/lib/agents/stores";

// GET /api/agent/stores/{id}: one store as agents see it.
export const GET = withAgentKey<{ params: Promise<{ id: string }> }>(async (_req, _a, ctx) => {
  const { id } = await ctx.params;
  return {
    status: 200,
    body: { store: await agentGetStore(id) },
    log: { outcome: "ok", target: `store:${id}` },
  };
});
