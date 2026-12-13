import { db } from "@/lib/db";
import { UNKNOWN_SRC } from "@/lib/members/source";
import { SETUP_INCLUDE, stepsFor } from "@/lib/stores/setup";
import { LOOP_TZ, beirutDayKey, beirutDayStart } from "@/lib/time";

// Business numbers for Loop's AI bots: GET /api/bot/stats (and the nightly CSVs, lib/bot/export.ts).
//
// Read-only: every query here is a find, count or groupBy. No member names, phone numbers,
// emails, member ids or device ids leave this file: members appear only as counts. Stores are
// businesses, so their id, name, category and activity are listed. Demo data is left out.
//
// Days and weeks are Beirut calendar days; weeks start on Monday and are labelled by that date.

export type GroupBy = "day" | "week";
export type StatsQuery = { from: string; to: string; groupBy: GroupBy };

export const DEFAULT_DAYS = 7;
export const MAX_DAYS = 366;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "2026-12-01" or any ISO date-time → the Beirut day "YYYY-MM-DD"; null if unreadable. */
function toDay(raw: string): string | null {
  const s = raw.trim();
  if (DAY_RE.test(s)) {
    const d = new Date(`${s}T12:00:00Z`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? null : s;
  }
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : beirutDayKey(d);
}

function shiftDay(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Monday of the week containing `day`. */
export function weekOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  return shiftDay(day, -((d.getUTCDay() + 6) % 7));
}

/** Read ?from, ?to and ?group_by. Defaults: the last 7 days up to today, by day. */
export function parseStatsQuery(
  params: URLSearchParams,
  now = new Date(),
): { ok: true; query: StatsQuery } | { ok: false; message: string } {
  const g = params.get("group_by") ?? "day";
  if (g !== "day" && g !== "week") return { ok: false, message: "group_by must be day or week." };
  const rawTo = params.get("to");
  const rawFrom = params.get("from");
  const to = rawTo ? toDay(rawTo) : beirutDayKey(now);
  if (!to) return { ok: false, message: "to must be an ISO date, like 2026-12-13." };
  const from = rawFrom ? toDay(rawFrom) : shiftDay(to, -(DEFAULT_DAYS - 1));
  if (!from) return { ok: false, message: "from must be an ISO date, like 2026-12-07." };
  if (from > to) return { ok: false, message: "from must be on or before to." };
  if (dayCount(from, to) > MAX_DAYS)
    return { ok: false, message: `The range can be at most ${MAX_DAYS} days.` };
  return { ok: true, query: { from, to, groupBy: g } };
}

function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 864e5) + 1;
}

/** Period labels from `from` to `to`, in order. */
export function periodsOf(q: StatsQuery): string[] {
  const out: string[] = [];
  for (let d = q.from; d <= q.to; d = shiftDay(d, 1)) {
    const key = q.groupBy === "week" ? weekOf(d) : d;
    if (out.at(-1) !== key) out.push(key);
  }
  return out;
}

const countBy = <T>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, number>();
  for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return m;
};
const sortedCounts = (m: Map<string, number>) =>
  Object.fromEntries([...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));
const latest = (...dates: (Date | null | undefined)[]) =>
  dates.reduce<Date | null>((a, d) => (d && (!a || d > a) ? d : a), null);

export async function getBotStats(q: StatsQuery, now = new Date()) {
  const start = beirutDayStart(q.from);
  const end = beirutDayStart(shiftDay(q.to, 1));
  const inRange = { gte: start, lt: end };
  const periods = periodsOf(q);
  const period = (at: Date) => {
    const day = beirutDayKey(at);
    return q.groupBy === "week" ? weekOf(day) : day;
  };
  const perPeriod = <T>(make: () => T) => new Map(periods.map((p) => [p, make()]));

  const [members, starts, visits, linkVisitors, claims, firstClaims, stores, topups] =
    await Promise.all([
      db.member.findMany({
        where: { joinedAt: inRange, user: { demo: false } },
        select: { joinedAt: true, src: true, sourceType: true },
      }),
      // Taps on /join (lib/members/signup.ts). The number is read only to count each person
      // once; it is never returned.
      db.memberSignup.findMany({
        where: { createdAt: inRange },
        select: { phone: true, src: true, verifiedAt: true, createdAt: true },
        orderBy: { createdAt: "asc" },
      }),
      db.joinVisit.findMany({
        where: { createdAt: inRange },
        select: { visitorId: true, src: true, createdAt: true },
      }),
      db.linkClick.findMany({
        where: { createdAt: inRange },
        select: { visitorId: true },
        distinct: ["visitorId"],
      }),
      db.claim.findMany({
        where: { createdAt: inRange, store: { demo: false } },
        select: { createdAt: true, memberId: true, storeId: true, status: true },
      }),
      db.member.count({ where: { activatedAt: inRange, user: { demo: false } } }),
      db.store.findMany({
        where: { demo: false, status: { not: "UNVERIFIED" } },
        include: { ...SETUP_INCLUDE, category: { select: { name: true } } },
        orderBy: { createdAt: "asc" },
      }),
      db.topupRequest.findMany({
        where: { status: "CONFIRMED", confirmedAt: inRange, store: { demo: false } },
        select: { storeId: true, confirmedAt: true, packPayCents: true, packCreditCents: true },
      }),
    ]);

  // Started but never confirmed: one per number (its first sign-up in the range), and only while
  // that number is not a member (an older row stays unverified when a later one was confirmed).
  const pendingPhones = [...new Set(starts.filter((s) => !s.verifiedAt).map((s) => s.phone))];
  const nowMembers = new Set(
    pendingPhones.length
      ? (
          await db.user.findMany({
            where: { phone: { in: pendingPhones }, member: { isNot: null } },
            select: { phone: true },
          })
        ).map((u) => u.phone)
      : [],
  );
  const seen = new Set<string>();
  const unverified = starts
    .filter((s) => {
      if (s.verifiedAt || nowMembers.has(s.phone) || seen.has(s.phone)) return false;
      seen.add(s.phone);
      return true;
    })
    .map((s) => ({ src: s.src ?? UNKNOWN_SRC, createdAt: s.createdAt }));
  const startedNumbers = new Set(starts.map((s) => s.phone)).size;

  // ─── members ───
  const mPer = perPeriod(() => ({
    verified: 0,
    unverified: 0,
    by_source: new Map<string, number>(),
    unverified_by_source: new Map<string, number>(),
  }));
  for (const m of members) {
    const row = mPer.get(period(m.joinedAt))!;
    row.verified++;
    row.by_source.set(m.src, (row.by_source.get(m.src) ?? 0) + 1);
  }
  for (const s of unverified) {
    const row = mPer.get(period(s.createdAt))!;
    row.unverified++;
    row.unverified_by_source.set(s.src, (row.unverified_by_source.get(s.src) ?? 0) + 1);
  }
  const verifiedBySrc = countBy(members, (m) => m.src);
  const unverifiedBySrc = countBy(unverified, (s) => s.src);
  const srcs = [...new Set([...verifiedBySrc.keys(), ...unverifiedBySrc.keys()])].sort(
    (a, b) => (verifiedBySrc.get(b) ?? 0) - (verifiedBySrc.get(a) ?? 0) || a.localeCompare(b),
  );

  // ─── claims ───
  const cPer = perPeriod(() => ({ claims: 0, members: new Set<string>(), used: 0 }));
  for (const c of claims) {
    const row = cPer.get(period(c.createdAt))!;
    row.claims++;
    row.members.add(c.memberId);
    if (c.status === "USED") row.used++;
  }
  const claimsByStore = countBy(claims, (c) => c.storeId);
  const lastClaimByStore = new Map<string, Date>();
  const [lastClaims, lastTopups, lastPerks] = await Promise.all([
    db.claim.groupBy({ by: ["storeId"], _max: { createdAt: true } }),
    db.topupRequest.groupBy({ by: ["storeId"], _max: { createdAt: true } }),
    db.perk.groupBy({ by: ["storeId"], _max: { createdAt: true } }),
  ]);
  for (const r of lastClaims)
    if (r._max.createdAt) lastClaimByStore.set(r.storeId, r._max.createdAt);
  const lastTopup = new Map(lastTopups.map((r) => [r.storeId, r._max.createdAt]));
  const lastPerk = new Map(lastPerks.map((r) => [r.storeId, r._max.createdAt]));
  const storeName = new Map(stores.map((s) => [s.id, s.name]));

  // ─── stores ───
  const newStores = perPeriod(() => 0);
  for (const s of stores) {
    const joined = s.verifiedAt ?? s.createdAt;
    if (joined >= start && joined < end)
      newStores.set(period(joined), newStores.get(period(joined))! + 1);
  }

  // ─── top-ups ───
  const tPer = perPeriod(() => ({ count: 0, paid_cents: 0, credit_cents: 0 }));
  const tStore = new Map<string, { count: number; paid_cents: number; credit_cents: number }>();
  for (const t of topups) {
    if (!tStore.has(t.storeId)) tStore.set(t.storeId, { count: 0, paid_cents: 0, credit_cents: 0 });
    for (const row of [tPer.get(period(t.confirmedAt!))!, tStore.get(t.storeId)!]) {
      row.count++;
      row.paid_cents += t.packPayCents;
      row.credit_cents += t.packCreditCents;
    }
  }
  const sum = (k: "count" | "paid_cents" | "credit_cents") =>
    [...tPer.values()].reduce((a, r) => a + r[k], 0);

  const joinVisitors = new Set(visits.map((v) => v.visitorId)).size;

  return {
    generated_at: now.toISOString(),
    range: { from: q.from, to: q.to, group_by: q.groupBy, timezone: LOOP_TZ, periods },
    members: {
      verified: members.length,
      unverified: unverified.length,
      by_period: periods.map((p) => {
        const r = mPer.get(p)!;
        return {
          period: p,
          signups: r.verified + r.unverified,
          verified: r.verified,
          unverified: r.unverified,
          by_source: sortedCounts(r.by_source),
          unverified_by_source: sortedCounts(r.unverified_by_source),
        };
      }),
      by_source: srcs.map((src) => ({
        src,
        signups: (verifiedBySrc.get(src) ?? 0) + (unverifiedBySrc.get(src) ?? 0),
        verified: verifiedBySrc.get(src) ?? 0,
        unverified: unverifiedBySrc.get(src) ?? 0,
      })),
      by_source_type: sortedCounts(countBy(members, (m) => m.sourceType.toLowerCase())),
    },
    claims: {
      total: claims.length,
      used: claims.filter((c) => c.status === "USED").length,
      unique_members: new Set(claims.map((c) => c.memberId)).size,
      by_period: periods.map((p) => {
        const r = cPer.get(p)!;
        return { period: p, claims: r.claims, used: r.used, unique_members: r.members.size };
      }),
      by_store: [...claimsByStore]
        .sort((a, b) => b[1] - a[1])
        .map(([id, n]) => ({ store_id: id, store_name: storeName.get(id) ?? null, claims: n })),
    },
    stores: {
      live_total: stores.filter((s) => s.status === "LIVE").length,
      total: stores.length,
      new_by_period: periods.map((p) => ({ period: p, new_stores: newStores.get(p)! })),
      list: stores.map((s) => {
        const missing = stepsFor(s).filter((x) => !x.done);
        return {
          id: s.id,
          slug: s.slug,
          name: s.name,
          category: s.category.name,
          src: s.src,
          status: s.status.toLowerCase(),
          joined_at: (s.verifiedAt ?? s.createdAt).toISOString(),
          live_at: s.liveAt?.toISOString() ?? null,
          last_activity_at:
            latest(
              lastClaimByStore.get(s.id),
              lastTopup.get(s.id),
              lastPerk.get(s.id),
              s.liveAt,
              s.verifiedAt ?? s.createdAt,
            )?.toISOString() ?? null,
          claims_in_range: claimsByStore.get(s.id) ?? 0,
          profile_complete: missing.length === 0,
          profile_missing: missing.map((x) => x.key),
        };
      }),
    },
    topups: {
      billing_live: true,
      count: sum("count"),
      paid_cents: sum("paid_cents"),
      credit_cents: sum("credit_cents"),
      by_period: periods.map((p) => ({ period: p, ...tPer.get(p)! })),
      by_store: [...tStore]
        .sort((a, b) => b[1].paid_cents - a[1].paid_cents)
        .map(([id, r]) => ({ store_id: id, store_name: storeName.get(id) ?? null, ...r })),
    },
    funnel: {
      link_visitors: linkVisitors.length,
      join_page_visitors: joinVisitors,
      signups_started: startedNumbers,
      verified: members.length,
      first_claim: firstClaims,
      notes:
        "link_visitors: unique devices that opened a tracked link (/r, /go, shop links). " +
        "join_page_visitors: unique devices that opened /join. signups_started: numbers that " +
        "tapped the button on /join. verified: new members. first_claim: members whose first claim fell in " +
        "the range. Visits to other pages are not tracked.",
    },
  };
}

export type BotStats = Awaited<ReturnType<typeof getBotStats>>;
