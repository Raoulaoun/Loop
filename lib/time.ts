// Loop runs on Beirut time: monthly budgets, partner months and job cut-offs
// all use calendar months in Asia/Beirut, whatever the server's own time zone.

export const LOOP_TZ = "Asia/Beirut";
export const DAY_MS = 24 * 60 * 60 * 1000;

/** UTC offset of Beirut at `at`, in minutes (e.g. 120 in winter, 180 in summer). */
function beirutOffsetMinutes(at: Date): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: LOOP_TZ, timeZoneName: "longOffset" })
    .formatToParts(at)
    .find((p) => p.type === "timeZoneName")!.value; // "GMT+02:00" or "GMT"
  const m = part.match(/GMT([+-])(\d{2}):(\d{2})/);
  if (!m) return 0;
  const minutes = Number(m[2]) * 60 + Number(m[3]);
  return m[1] === "-" ? -minutes : minutes;
}

/** Year and month (1–12) of `at` in Beirut. */
export function beirutYearMonth(at: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: LOOP_TZ,
    year: "numeric",
    month: "numeric",
  }).formatToParts(at);
  return {
    year: Number(parts.find((p) => p.type === "year")!.value),
    month: Number(parts.find((p) => p.type === "month")!.value),
  };
}

/** The instant Beirut local time is 00:00 on the 1st of the given month. */
export function beirutMonthStartOf(year: number, month: number): Date {
  const guess = Date.UTC(year, month - 1, 1);
  // Offset at local midnight can differ from the offset at UTC midnight on DST days; two passes settle it.
  let instant = guess - beirutOffsetMinutes(new Date(guess)) * 60_000;
  instant = guess - beirutOffsetMinutes(new Date(instant)) * 60_000;
  return new Date(instant);
}

/** The Beirut calendar day of `at`, as "YYYY-MM-DD". */
export function beirutDayKey(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: LOOP_TZ }).format(at);
}

/** The instant Beirut local time is 00:00 on the given day ("YYYY-MM-DD"). */
export function beirutDayStart(ymd: string): Date {
  const [y, m, d] = ymd.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  let instant = guess - beirutOffsetMinutes(new Date(guess)) * 60_000;
  instant = guess - beirutOffsetMinutes(new Date(instant)) * 60_000;
  return new Date(instant);
}

/** Start (inclusive) and end (exclusive) of the Beirut calendar month containing `at`. */
export function beirutMonthRange(at: Date = new Date()): { start: Date; end: Date } {
  const { year, month } = beirutYearMonth(at);
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return { start: beirutMonthStartOf(year, month), end: beirutMonthStartOf(next.year, next.month) };
}

/** Beirut month before the one containing `at`, as "YYYY-MM" with its range. */
export function previousBeirutMonth(at: Date = new Date()): {
  key: string;
  start: Date;
  end: Date;
} {
  const { start } = beirutMonthRange(at);
  const prev = beirutMonthRange(new Date(start.getTime() - 1));
  return { key: monthKey(prev.start), ...prev };
}

/** "YYYY-MM" for the Beirut month containing `at`. */
export function monthKey(at: Date): string {
  const { year, month } = beirutYearMonth(at);
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Range of a "YYYY-MM" key. */
export function monthKeyRange(key: string): { start: Date; end: Date } {
  const [y, m] = key.split("-").map(Number);
  return beirutMonthRange(beirutMonthStartOf(y, m));
}

export function addDays(at: Date, days: number): Date {
  return new Date(at.getTime() + days * DAY_MS);
}

/** Same day-of-month `months` later (clamped to the month's last day). */
export function addMonths(at: Date, months: number): Date {
  const d = new Date(at.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: LOOP_TZ,
  day: "numeric",
  month: "short",
});
const dateYearFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: LOOP_TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
});
const timeFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: LOOP_TZ,
  hour: "2-digit",
  minute: "2-digit",
});
const monthFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: LOOP_TZ,
  month: "long",
  year: "numeric",
});

/** "5 Dec", or "5 Dec 2025" when not this year. */
export function formatDate(at: Date, now: Date = new Date()): string {
  return beirutYearMonth(at).year === beirutYearMonth(now).year
    ? dateFmt.format(at)
    : dateYearFmt.format(at);
}

export function formatDateTime(at: Date): string {
  return `${formatDate(at)}, ${timeFmt.format(at)}`;
}

/** "today", "yesterday", or a date. */
export function formatDay(at: Date, now: Date = new Date()): string {
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: LOOP_TZ }).format(d);
  if (key(at) === key(now)) return "today";
  if (key(at) === key(addDays(now, -1))) return "yesterday";
  return formatDate(at, now);
}

/** "December 2026" for a "2026-12" key. */
export function formatMonthKey(key: string): string {
  return monthFmt.format(monthKeyRange(key).start);
}

/** "Good morning" / "Good afternoon" / "Good evening" in Beirut. */
export function greeting(now: Date = new Date()): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: LOOP_TZ,
      hour: "numeric",
      hourCycle: "h23",
    }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
