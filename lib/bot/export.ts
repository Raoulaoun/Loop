import { db } from "@/lib/db";
import { beirutDayKey } from "@/lib/time";
import { transaction } from "@/lib/tx";
import { type BotStats, getBotStats } from "./stats";

// Nightly CSVs for the bots: the same numbers as GET /api/bot/stats, by day, for the last
// 30 full Beirut days. Written by the "bot-export" job at 02:00 Beirut into the BotExport table
// (never public storage) and read with GET /api/bot/export/latest?file=<name> and the same key.

export const EXPORT_FILES = ["stats.csv", "members_by_source.csv", "stores.csv"] as const;
export type ExportFile = (typeof EXPORT_FILES)[number];
export const EXPORT_DAYS = 30;
const KEEP_DAYS = 14;

export const isExportFile = (f: string | null): f is ExportFile =>
  (EXPORT_FILES as readonly string[]).includes(f ?? "");

/** One CSV cell: quoted when needed; a leading = + - @ is defused for spreadsheets. */
function cell(v: string | number | boolean | null): string {
  const s = v === null ? "" : String(v);
  const safe = typeof v === "string" && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
const csv = (rows: (string | number | boolean | null)[][]) =>
  rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

export function statsCsvs(s: BotStats): Record<ExportFile, string> {
  const at = (arr: { period: string }[], p: string) => arr.find((r) => r.period === p);
  const statsRows = s.range.periods.map((p) => {
    const m = at(s.members.by_period, p) as BotStats["members"]["by_period"][number];
    const c = at(s.claims.by_period, p) as BotStats["claims"]["by_period"][number];
    const n = at(s.stores.new_by_period, p) as BotStats["stores"]["new_by_period"][number];
    const t = at(s.topups.by_period, p) as BotStats["topups"]["by_period"][number];
    return [
      p,
      m.signups,
      m.verified,
      m.unverified,
      c.claims,
      c.used,
      c.unique_members,
      n.new_stores,
      t.count,
      t.paid_cents,
      t.credit_cents,
    ];
  });
  const sourceRows = s.members.by_period.flatMap((m) => {
    const srcs = [
      ...new Set([...Object.keys(m.by_source), ...Object.keys(m.unverified_by_source)]),
    ];
    return srcs.sort().map((src) => {
      const v = m.by_source[src] ?? 0;
      const u = m.unverified_by_source[src] ?? 0;
      return [m.period, src, v + u, v, u];
    });
  });
  const topupByStore = new Map(s.topups.by_store.map((t) => [t.store_id, t]));
  const storeRows = s.stores.list.map((st) => [
    st.id,
    st.slug,
    st.name,
    st.category,
    st.src,
    st.status,
    st.joined_at,
    st.live_at,
    st.last_activity_at,
    st.claims_in_range,
    st.profile_complete,
    st.profile_missing.join(";"),
    topupByStore.get(st.id)?.count ?? 0,
    topupByStore.get(st.id)?.paid_cents ?? 0,
  ]);
  return {
    "stats.csv": csv([
      [
        "period",
        "signups",
        "verified",
        "unverified",
        "claims",
        "claims_used",
        "unique_claimers",
        "new_stores",
        "topups_count",
        "topups_paid_cents",
        "topups_credit_cents",
      ],
      ...statsRows,
    ]),
    "members_by_source.csv": csv([
      ["period", "src", "signups", "verified", "unverified"],
      ...sourceRows,
    ]),
    "stores.csv": csv([
      [
        "id",
        "slug",
        "name",
        "category",
        "src",
        "status",
        "joined_at",
        "live_at",
        "last_activity_at",
        "claims_in_range",
        "profile_complete",
        "profile_missing",
        "topups_count_in_range",
        "topups_paid_cents_in_range",
      ],
      ...storeRows,
    ]),
  };
}

/** The "bot-export" job: write tonight's three files, drop ones older than 14 days. */
export async function writeBotExport(now = new Date()) {
  const yesterday = beirutDayKey(new Date(now.getTime() - 864e5));
  const from = beirutDayKey(new Date(now.getTime() - EXPORT_DAYS * 864e5));
  const files = statsCsvs(await getBotStats({ from, to: yesterday, groupBy: "day" }, now));
  await transaction(async (tx) => {
    await tx.botExport.createMany({
      data: EXPORT_FILES.map((file) => ({ file, content: files[file], createdAt: now })),
    });
    await tx.botExport.deleteMany({
      where: { createdAt: { lt: new Date(now.getTime() - KEEP_DAYS * 864e5) } },
    });
  });
  return { from, to: yesterday, files: EXPORT_FILES.length };
}

export async function latestBotExport(file: ExportFile) {
  return db.botExport.findFirst({ where: { file }, orderBy: { createdAt: "desc" } });
}
