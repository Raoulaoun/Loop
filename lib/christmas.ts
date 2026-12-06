import { getSetting } from "@/lib/settings";
import { addDays, beirutDayStart } from "@/lib/time";
import type { Tx } from "@/lib/tx";

// Christmas launch offer (Dec 2026). Between the first and last day of the
// `christmasWindow` setting (Beirut days, inclusive), every lead is free: it is
// charged $0.00 with this note, never touches cash or bonus credit, and a store's
// balance or budget never blocks it. Stores that got a lead in the window form the
// Christmas cohort: no founding credit for them afterwards (lib/review, lib/jobs).
// To switch the offer off without a deploy, move the dates into the past in admin settings.

export const CHRISTMAS_NOTE = "Free during Christmas";

export type ChristmasWindow = {
  /** First instant of the first free day (inclusive). */
  start: Date;
  /** First instant after the last free day (exclusive). */
  end: Date;
  /** Labels for copy, e.g. "Dec 7" and "Dec 28". */
  firstLabel: string;
  lastLabel: string;
};

const label = (ymd: string) =>
  new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(`${ymd}T12:00:00Z`),
  );

export function windowFrom(w: { firstDay: string; lastDay: string }): ChristmasWindow {
  return {
    start: beirutDayStart(w.firstDay),
    end: addDays(beirutDayStart(w.lastDay), 1),
    firstLabel: label(w.firstDay),
    lastLabel: label(w.lastDay),
  };
}

export async function getChristmasWindow(client: Pick<Tx, "setting">): Promise<ChristmasWindow> {
  return windowFrom(await getSetting(client, "christmasWindow"));
}

export function inWindow(w: Pick<ChristmasWindow, "start" | "end">, at: Date): boolean {
  return at >= w.start && at < w.end;
}

/** Is `now` inside the free window? */
export async function isChristmasFree(client: Pick<Tx, "setting">, now = new Date()) {
  return inWindow(await getChristmasWindow(client), now);
}

export type ChristmasPhase = "before" | "during" | "after";
export function phaseOf(w: Pick<ChristmasWindow, "start" | "end">, now: Date): ChristmasPhase {
  return now < w.start ? "before" : now < w.end ? "during" : "after";
}

/** Christmas cohort: the store got at least one lead inside the window (derived, no flag). */
export async function inChristmasCohort(
  client: Pick<Tx, "setting" | "lead">,
  storeId: string,
): Promise<boolean> {
  const w = await getChristmasWindow(client);
  return !!(await client.lead.findFirst({
    where: { storeId, createdAt: { gte: w.start, lt: w.end } },
    select: { id: true },
  }));
}

/** A lead charged nothing: only Christmas leads are created at $0. */
export function isFreeLead(lead: { priceCents: number }) {
  return lead.priceCents === 0;
}

/** Free Christmas leads a store got (count), for the store panel. */
export async function christmasLeadCount(client: Pick<Tx, "setting" | "lead">, storeId: string) {
  const w = await getChristmasWindow(client);
  return client.lead.count({ where: { storeId, createdAt: { gte: w.start, lt: w.end } } });
}
