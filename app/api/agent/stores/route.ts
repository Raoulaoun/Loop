import { AppError } from "@/lib/errors";
import { readJson, withAgentKey } from "@/lib/agents/auth";
import { agentImage } from "@/lib/agents/images";
import {
  agentCreateStore,
  agentGetStore,
  agentListStores,
  agentStoreSchema,
  PUBLISH_FIELDS,
} from "@/lib/agents/stores";
import { saveImage } from "@/lib/storage";

// GET  /api/agent/stores?status=pending|live|all  stores for review (default pending)
// POST /api/agent/stores                          create a store from its DM pack, as a draft

export const GET = withAgentKey(async (req) => {
  const s = new URL(req.url).searchParams.get("status") ?? "pending";
  if (!["pending", "live", "all"].includes(s))
    throw new AppError("INVALID_INPUT", "status is pending, live or all.");
  const stores = await agentListStores(s as "pending" | "live" | "all");
  return { status: 200, body: { status: s, stores }, log: { outcome: "ok" } };
});

export const POST = withAgentKey(async (req, agent) => {
  const raw = await req
    .clone()
    .json()
    .catch(() => null);
  const tried = raw && typeof raw === "object" ? PUBLISH_FIELDS.filter((f) => f in raw) : [];
  if (tried.length)
    throw new AppError(
      "INVALID_INPUT",
      "Agents can't set a store live. Remove the field: Loop's admin publishes stores after review.",
      { fields: Object.fromEntries(tried.map((f) => [f, "Not allowed."])) },
    );
  const input = await readJson(req, agentStoreSchema);
  const r = await agentCreateStore(input, agent, async (img, kind, i) =>
    saveImage(await agentImage(img, `${kind}-${i}`), "stores/agent", kind === "logo" ? 800 : 2000),
  );
  const store = await agentGetStore(r.storeId);
  return {
    status: r.created ? 201 : 200,
    body: {
      created: r.created,
      ...(r.created ? {} : { duplicate: { matched_on: r.matchedOn } }),
      store,
    },
    log: r.created
      ? { outcome: "created", target: `store:${r.storeId}` }
      : { outcome: "existing", reason: `duplicate ${r.matchedOn}`, target: `store:${r.storeId}` },
  };
});
