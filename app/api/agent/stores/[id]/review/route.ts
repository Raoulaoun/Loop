import { readJson, withAgentKey } from "@/lib/agents/auth";
import { agentGetStore, agentReviewSchema, recordAgentReview } from "@/lib/agents/stores";

// POST /api/agent/stores/{id}/review: record qualified / not_qualified. Never publishes.
export const POST = withAgentKey<{ params: Promise<{ id: string }> }>(async (req, agent, ctx) => {
  const { id } = await ctx.params;
  const input = await readJson(req, agentReviewSchema);
  const review = await recordAgentReview(id, input, agent);
  return {
    status: 201,
    body: {
      review: {
        id: review.id,
        result: review.result,
        reason: review.reason,
        agent: review.agent,
        at: review.createdAt.toISOString(),
      },
      store: await agentGetStore(id),
    },
    log: { outcome: "created", reason: `review ${input.result}`, target: `store:${id}` },
  };
});
