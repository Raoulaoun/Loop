import { getChristmasWindow, inChristmasCohort, isChristmasFree, phaseOf } from "@/lib/christmas";
import { writeBotExport } from "@/lib/bot/export";
import { db } from "@/lib/db";
import { addFoundingCredit, expireCredit } from "@/lib/ledger/credit";
import { finaliseCharges } from "@/lib/ledger/charge";
import { getStoreMoney } from "@/lib/ledger/balance";
import { ownerPhones, refreshStoreState } from "@/lib/ledger/store-state";
import { usd } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { computePartnerEarnings } from "@/lib/partners/earnings";
import { previousBeirutMonth } from "@/lib/time";
import { lockStore, transaction } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";

// Scheduled jobs (spec: "Scheduled jobs"). Each is safe to run twice and
// returns a small summary for the logs.

export const JOBS = {
  /** Hourly: PENDING charges older than 7 days with no open dispute become FINAL (rule 8). */
  "finalise-charges": async (now: Date) => ({
    finalised: await transaction((tx) => finaliseCharges(tx, now)),
  }),

  /** Daily 02:00: ISSUED claims past expiresAt become EXPIRED. */
  "expire-claims": async (now: Date) => {
    const r = await db.claim.updateMany({
      where: { status: "ISSUED", expiresAt: { lte: now } },
      data: { status: "EXPIRED" },
    });
    return { expired: r.count };
  },

  /** Daily 02:10: perks past endsAt become ENDED. */
  "end-perks": async (now: Date) => {
    const r = await db.perk.updateMany({
      where: { status: { in: ["LIVE", "PAUSED", "IN_REVIEW", "DRAFT"] }, endsAt: { lte: now } },
      data: { status: "ENDED" },
    });
    return { ended: r.count };
  },

  /** 1st of the month 00:05: lift BUDGET pauses where the store can pay again (rule 6). */
  "budget-reset": async (now: Date) => {
    const stores = await db.store.findMany({
      where: { status: "PAUSED", pauseReason: "BUDGET" },
      select: { id: true },
    });
    let resumed = 0;
    for (const s of stores) {
      const ids = await transaction(async (tx) => {
        await lockStore(tx, s.id);
        return refreshStoreState(tx, s.id, {
          now,
          resumeText: "a new month started and your budget has room",
        });
      });
      await dispatch(ids);
      const after = await db.store.findUniqueOrThrow({
        where: { id: s.id },
        select: { status: true },
      });
      if (after.status === "LIVE") resumed++;
    }
    return { checked: stores.length, resumed };
  },

  /**
   * Hourly: WhatsApp the owner when 20% of their last top-up's credit is left,
   * and again when they can't pay for one more lead. Once each per top-up.
   */
  "low-balance-alerts": async (now: Date) => {
    const stores = await db.store.findMany({
      where: { status: { in: ["LIVE", "PAUSED"] } },
      select: { id: true, name: true, leadPriceCents: true },
    });
    let sent = 0;
    for (const s of stores) {
      const last = await db.topupRequest.findFirst({
        where: { storeId: s.id, status: "CONFIRMED" },
        orderBy: { confirmedAt: "desc" },
      });
      if (!last) continue;
      if (await isChristmasFree(db, now)) continue; // nothing is spent while leads are free
      const money = await getStoreMoney(db, s.id, now);
      const level =
        money.available < s.leadPriceCents
          ? "zero"
          : money.available <= Math.floor(last.packCreditCents * 0.2)
            ? "low"
            : null;
      if (!level) continue;
      const already = await db.message.findFirst({
        where: {
          template: "store_low_balance",
          AND: [
            { payload: { path: ["meta", "topupId"], equals: last.id } },
            { payload: { path: ["meta", "level"], equals: level } },
          ],
        },
      });
      if (already) continue;
      const ids = await transaction(async (tx) => {
        const out: string[] = [];
        for (const to of await ownerPhones(tx, s.id))
          out.push(
            await queueMessage(tx, {
              to,
              template: "store_low_balance",
              vars: { store: s.name, amount: (Math.max(0, money.available) / 100).toFixed(2) },
              meta: { topupId: last.id, level },
            }),
          );
        return out;
      });
      await dispatch(ids);
      sent += ids.length;
    }
    return { sent };
  },

  /**
   * Hourly: Christmas offer edges (lib/christmas.ts). Re-checks every store's state, so stores
   * paused for credit go live when the free window opens and pause again when it closes.
   * After the window: grant founding credit approved during it, except to the Christmas cohort.
   */
  christmas: async (now: Date) => {
    const w = await getChristmasWindow(db);
    const stores = await db.store.findMany({
      where: {
        OR: [{ status: "LIVE" }, { status: "PAUSED", pauseReason: { in: ["BALANCE", "BUDGET"] } }],
      },
      select: { id: true, status: true },
    });
    let changed = 0;
    for (const s of stores) {
      const ids = await transaction(async (tx) => {
        await lockStore(tx, s.id);
        return refreshStoreState(tx, s.id, { now, resumeText: "Christmas leads are free" });
      });
      await dispatch(ids);
      if (ids.length) changed++;
    }
    let founding = 0;
    if (phaseOf(w, now) === "after") {
      const pending = await db.store.findMany({ where: { foundingPending: true } });
      for (const s of pending) {
        const ids = await transaction(async (tx) => {
          await lockStore(tx, s.id);
          await tx.store.update({ where: { id: s.id }, data: { foundingPending: false } });
          if (await inChristmasCohort(tx, s.id)) return [];
          const leads = await getSetting(tx, "foundingCreditLeads");
          if (leads <= 0) return [];
          founding++;
          return addFoundingCredit(tx, s.id, leads * s.leadPriceCents, null, undefined, now);
        });
        await dispatch(ids);
      }
    }
    return { checked: stores.length, changed, founding };
  },

  /** 2nd of the month 03:00: last month's partner earnings (rule 12). */
  "partner-earnings": async (now: Date) => {
    const { key } = previousBeirutMonth(now);
    const rows = await computePartnerEarnings(key);
    return {
      month: key,
      partners: rows.length,
      shareCents: rows.reduce((s, r) => s + r.shareCents, 0),
    };
  },

  /** 1st of the month 04:00: expire credit older than 12 months (rule 10). */
  "credit-expiry": async (now: Date) => {
    const stores = await db.store.findMany({
      where: { ledger: { some: { type: { in: ["TOPUP", "BONUS", "FOUNDING"] } } } },
      select: { id: true },
    });
    let expiredCents = 0;
    for (const s of stores) {
      const r = await transaction((tx) => expireCredit(tx, s.id, now));
      await dispatch(r.messageIds);
      expiredCents += r.expiredCents;
    }
    return { stores: stores.length, expired: usd(expiredCents) };
  },

  /** Daily 03:30: delete used or expired phone verifications older than 7 days, and expired sessions. */
  cleanup: async (now: Date) => {
    const weekAgo = new Date(now.getTime() - 7 * 86_400_000);
    const v = await db.phoneVerification.deleteMany({
      where: {
        createdAt: { lt: weekAgo },
        OR: [{ usedAt: { not: null } }, { expiresAt: { lt: now } }],
      },
    });
    const s = await db.session.deleteMany({ where: { expiresAt: { lt: now } } });
    const e = await db.errorLog.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } },
    });
    const p = await db.passwordAttempt.deleteMany({ where: { createdAt: { lt: weekAgo } } });
    return { verifications: v.count, sessions: s.count, errors: e.count, passwordTries: p.count };
  },

  /** Daily 02:00: the bots' CSVs (stats, members by source, stores) for the last 30 days. */
  "bot-export": (now: Date) => writeBotExport(now),
} satisfies Record<string, (now: Date) => Promise<Record<string, unknown>>>;

export type JobName = keyof typeof JOBS;
export const isJobName = (s: string): s is JobName => s in JOBS;

/** Run a job and log the outcome (one AuditLog row per run, actor = system). */
export async function runJob<N extends JobName>(
  name: N,
  now = new Date(),
): Promise<Awaited<ReturnType<(typeof JOBS)[N]>>> {
  const started = Date.now();
  let result: Awaited<ReturnType<(typeof JOBS)[N]>>;
  try {
    result = (await JOBS[name](now)) as Awaited<ReturnType<(typeof JOBS)[N]>>;
  } catch (e) {
    // Failed runs are logged too, so admin → Activity shows them.
    await db.auditLog
      .create({
        data: {
          actorId: null,
          action: `job.${name}.failed`,
          target: `job:${name}`,
          data: { error: e instanceof Error ? e.message : String(e), ms: Date.now() - started },
        },
      })
      .catch(() => {});
    throw e;
  }
  await db.auditLog.create({
    data: {
      actorId: null,
      action: `job.${name}`,
      target: `job:${name}`,
      data: { ...result, ms: Date.now() - started },
    },
  });
  return result;
}
