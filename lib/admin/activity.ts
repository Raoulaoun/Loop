import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { JOBS, type JobName } from "@/lib/jobs";

// Admin → Activity: audit log review and system health (milestone 10).

const HOUR = 3_600_000;

/** How long after its last successful run a job counts as late. Monthly jobs aren't checked. */
const EXPECTED_EVERY: Partial<Record<JobName, number>> = {
  "finalise-charges": 2 * HOUR,
  "low-balance-alerts": 2 * HOUR,
  christmas: 2 * HOUR,
  "expire-claims": 26 * HOUR,
  "end-perks": 26 * HOUR,
  cleanup: 26 * HOUR,
  "bot-export": 26 * HOUR,
};

export type JobHealth = {
  name: JobName;
  lastRunAt: Date | null;
  lastFailedAt: Date | null;
  lastError: string | null;
  state: "ok" | "late" | "failing" | "never";
};

export async function systemHealth(now = new Date()) {
  const dayAgo = new Date(now.getTime() - 24 * HOUR);
  const names = Object.keys(JOBS) as JobName[];
  const [errors24h, failedMessages24h, recentErrors, failedMessages, jobRows] = await Promise.all([
    db.errorLog.count({ where: { createdAt: { gt: dayAgo } } }),
    db.message.count({ where: { status: "FAILED", createdAt: { gt: dayAgo } } }),
    db.errorLog.findMany({ orderBy: { createdAt: "desc" }, take: 10 }),
    db.message.findMany({
      where: { status: "FAILED" },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, toPhone: true, template: true, createdAt: true },
    }),
    Promise.all(
      names.map(async (name) => {
        const [ok, failed] = await Promise.all([
          db.auditLog.findFirst({
            where: { action: `job.${name}` },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true },
          }),
          db.auditLog.findFirst({
            where: { action: `job.${name}.failed` },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, data: true },
          }),
        ]);
        return { name, ok, failed };
      }),
    ),
  ]);

  const jobs: JobHealth[] = jobRows.map(({ name, ok, failed }) => {
    const lastRunAt = ok?.createdAt ?? null;
    const lastFailedAt = failed?.createdAt ?? null;
    const every = EXPECTED_EVERY[name];
    let state: JobHealth["state"] = "ok";
    if (lastFailedAt && (!lastRunAt || lastFailedAt > lastRunAt)) state = "failing";
    else if (!lastRunAt) state = "never";
    else if (every && now.getTime() - lastRunAt.getTime() > every) state = "late";
    return {
      name,
      lastRunAt,
      lastFailedAt,
      lastError: (failed?.data as { error?: string } | null)?.error ?? null,
      state,
    };
  });

  return { errors24h, failedMessages24h, recentErrors, failedMessages, jobs };
}

/** Filters on the audit log: the first part of the action ("store", "topup", "job"…). */
export const AUDIT_AREAS = [
  "store",
  "review",
  "topup",
  "ledger",
  "dispute",
  "member",
  "user",
  "partner",
  "setting",
  "category",
  "code",
  "leads",
  "job",
] as const;

export const AUDIT_PAGE_SIZE = 50;

/** Newest first; `before` pages back by createdAt. Actors are resolved to names. */
export async function auditPage(opts: { area?: string; q?: string; before?: Date }) {
  const where: Prisma.AuditLogWhereInput = {
    ...(opts.area ? { action: { startsWith: `${opts.area}.` } } : {}),
    ...(opts.q ? { target: { contains: opts.q } } : {}),
    ...(opts.before ? { createdAt: { lt: opts.before } } : {}),
  };
  const rows = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: AUDIT_PAGE_SIZE + 1,
  });
  const more = rows.length > AUDIT_PAGE_SIZE;
  const page = rows.slice(0, AUDIT_PAGE_SIZE);
  const actorIds = [...new Set(page.map((r) => r.actorId).filter((x): x is string => !!x))];
  const actors = await db.user.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true, phone: true },
  });
  const byId = new Map(actors.map((a) => [a.id, a]));
  return {
    rows: page.map((r) => ({ ...r, actor: r.actorId ? (byId.get(r.actorId) ?? null) : null })),
    nextBefore: more ? page[page.length - 1].createdAt : null,
  };
}
