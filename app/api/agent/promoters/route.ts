import { readJson, withAgentKey } from "@/lib/agents/auth";
import {
  agentCreatePromoter,
  agentListPromoters,
  agentPromoterSchema,
  promoterCounts,
  promoterJson,
} from "@/lib/agents/promoters";
import { db } from "@/lib/db";

// GET  /api/agent/promoters  every promoter code with members joined / claimed (counts only)
// POST /api/agent/promoters  make a code for an Instagram handle, or return the one it has

export const GET = withAgentKey(async () => ({
  status: 200,
  body: { promoters: await agentListPromoters() },
  log: { outcome: "ok" },
}));

export const POST = withAgentKey(async (req, agent) => {
  const input = await readJson(req, agentPromoterSchema);
  const r = await agentCreatePromoter(input, agent);
  const p = await db.partner.findUniqueOrThrow({ where: { id: r.partnerId } });
  const counts = await promoterCounts([p.id]);
  return {
    status: r.created ? 201 : 200,
    body: { created: r.created, promoter: promoterJson(p, counts.get(p.id)) },
    log: {
      outcome: r.created ? "created" : "existing",
      target: `partner:${r.partnerId}`,
    },
  };
});
