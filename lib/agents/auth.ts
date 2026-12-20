import { db } from "@/lib/db";
import { AppError, isAppError } from "@/lib/errors";
import { verifyApiKey } from "@/lib/links";
import { rateWindow } from "@/lib/rate-window";

// The agent API (/api/agent): Loop's agents create stores as drafts, record store reviews and
// make promoter codes. Keys are made in Admin → Links with "Agent API" (scope "agent"); only the
// hash is kept, each agent gets its own and Raoul can revoke it there. A links key, the stats
// key (BOT_STATS_KEY) or no key gets 401. Nothing here returns member names or numbers.

export const AGENT_RATE_LIMIT = 60;
export const AGENT_RATE_WINDOW_MS = 60 * 60_000;
const limiter = rateWindow(AGENT_RATE_LIMIT, AGENT_RATE_WINDOW_MS);
export const resetAgentRateLimit = () => limiter.reset();

export type AgentKey = { id: string; name: string };

/** What a handler tells the log about the call. */
export type AgentOutcome = {
  outcome: "created" | "existing" | "ok" | "rejected";
  reason?: string;
  target?: string;
};

type Handler<C> = (
  req: Request,
  agent: AgentKey,
  ctx: C,
) => Promise<{ status: number; body: unknown; log: AgentOutcome }>;

const json = (body: unknown, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

const STATUS: Record<string, number> = {
  NOT_FOUND: 404,
  STORE_NOT_FOUND: 404,
  PARTNER_CODE_TAKEN: 409,
  PROMOTER_APPLIED: 409,
  STORE_NOT_PENDING: 409,
  CONSENT_MISSING: 422,
};

async function log(
  agent: AgentKey,
  req: Request,
  o: Omit<AgentOutcome, "outcome"> & { outcome: string },
) {
  await db.agentCall
    .create({
      data: {
        apiKeyId: agent.id,
        agent: agent.name,
        method: req.method,
        path: new URL(req.url).pathname,
        outcome: o.outcome,
        reason: o.reason?.slice(0, 300) ?? null,
        target: o.target ?? null,
      },
    })
    .catch((e) => console.error("[api/agent] log failed", e));
}

/** Check the agent key and the rate limit, run the handler, log the call. */
export function withAgentKey<C>(fn: Handler<C>) {
  return async (req: Request, ctx: C) => {
    const key = await verifyApiKey(req.headers.get("authorization"), "agent");
    if (!key)
      return json(
        {
          error: "UNAUTHORIZED",
          message:
            "Send Authorization: Bearer <agent key>. Agent keys are made in Loop admin → Links.",
        },
        401,
        { "WWW-Authenticate": "Bearer" },
      );
    const agent = { id: key.id, name: key.name };
    const r = limiter.hit(key.id);
    if (!r.ok) {
      await log(agent, req, { outcome: "rate_limited", reason: `${AGENT_RATE_LIMIT} per hour` });
      return json(
        { error: "RATE_LIMITED", message: `${AGENT_RATE_LIMIT} requests per hour.` },
        429,
        { "Retry-After": String(r.retryAfter) },
      );
    }
    const headers = {
      "X-RateLimit-Limit": String(AGENT_RATE_LIMIT),
      "X-RateLimit-Remaining": String(r.remaining),
    };
    try {
      const out = await fn(req, agent, ctx);
      await log(agent, req, out.log);
      return json(out.body, out.status, headers);
    } catch (e) {
      if (isAppError(e)) {
        const f = e.details?.fields as Record<string, string> | undefined;
        const fields = f ? ` ${JSON.stringify(f)}` : "";
        await log(agent, req, { outcome: "rejected", reason: `${e.code}: ${e.message}${fields}` });
        return json(
          { error: e.code, message: e.message, ...(f ? { fields: f } : {}) },
          STATUS[e.code] ?? 400,
          headers,
        );
      }
      console.error("[api/agent]", e);
      await log(agent, req, { outcome: "rejected", reason: "UNEXPECTED" });
      return json({ error: "UNEXPECTED", message: "Something went wrong." }, 500, headers);
    }
  };
}

/** Parse a JSON body with a zod-like schema; a bad body is an INVALID_INPUT with the fields. */
export async function readJson<T>(
  req: Request,
  schema: {
    safeParse: (
      v: unknown,
    ) =>
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
): Promise<T> {
  const raw = await req.json().catch(() => undefined);
  if (raw === undefined) throw new AppError("INVALID_INPUT", "Send a JSON body.");
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const i of parsed.error.issues) fields[i.path.join(".") || "body"] ??= i.message;
    throw new AppError("INVALID_INPUT", "Check the fields.", { fields });
  }
  return parsed.data;
}
