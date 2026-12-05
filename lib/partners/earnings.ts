import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { usd } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";
import { addDays, addMonths, formatMonthKey, monthKeyRange } from "@/lib/time";
import { transaction } from "@/lib/tx";
import { dispatch, queueMessage } from "@/lib/whatsapp";

// Rule 12. Partner earnings for one Beirut calendar month.

/** Share of revenue at `bps`, rounded toward zero to the cent (refund-heavy months can be negative). */
export function shareCents(revenueCents: number, bps: number): number {
  const raw = (revenueCents * bps) / 10_000;
  return raw >= 0 ? Math.floor(raw) : -Math.floor(-raw);
}

/**
 * Creator partners: cash value of their members' lead charges that became FINAL in
 * the month, minus cash refunds made in the month. A member counts once activated
 * (first claim), for `partner.months` months from joining.
 */
export async function creatorRevenue(
  partnerId: string,
  months: number,
  monthKey: string,
): Promise<number> {
  const { start, end } = monthKeyRange(monthKey);
  const inWindow = (m: { joinedAt: Date; activatedAt: Date | null }, at: Date) =>
    m.activatedAt !== null && m.activatedAt <= at && at < addMonths(m.joinedAt, months);

  const charges = await db.ledgerEntry.findMany({
    where: {
      type: "LEAD_CHARGE",
      status: "FINAL",
      finalAt: { gte: start, lt: end },
      lead: { member: { partnerId } },
    },
    include: { lead: { include: { member: true } } },
  });
  const refunds = await db.ledgerEntry.findMany({
    where: {
      type: "REFUND",
      status: { not: "VOID" },
      createdAt: { gte: start, lt: end },
      lead: { member: { partnerId } },
    },
    include: { lead: { include: { member: true, ledger: { where: { type: "LEAD_CHARGE" } } } } },
  });
  let revenue = 0;
  for (const c of charges)
    if (c.lead && inWindow(c.lead.member, c.createdAt)) revenue += -c.cashCents;
  for (const r of refunds) {
    const charge = r.lead?.ledger[0];
    if (r.lead && charge && inWindow(r.lead.member, charge.createdAt)) revenue -= r.cashCents;
  }
  return revenue;
}

/** Store introducers: cash top-ups confirmed in the month, within N months of the store going live. */
export async function introducerRevenue(
  partnerId: string,
  months: number,
  monthKey: string,
): Promise<number> {
  const { start, end } = monthKeyRange(monthKey);
  const topups = await db.topupRequest.findMany({
    where: {
      status: "CONFIRMED",
      confirmedAt: { gte: start, lt: end },
      store: { introducerId: partnerId },
    },
    include: { store: true },
  });
  return topups
    .filter((t) => t.store.liveAt && t.confirmedAt! < addMonths(t.store.liveAt, months))
    .reduce((sum, t) => sum + t.packPayCents, 0);
}

/**
 * Compute and store every partner's earning for `monthKey` ("2026-11").
 * Safe to run twice: unpaid rows are recomputed, paid rows are left alone.
 */
export async function computePartnerEarnings(monthKey: string) {
  const settings = await getAllSettings(db);
  const { end } = monthKeyRange(monthKey);
  const partners = await db.partner.findMany({ where: { status: { in: ["APPROVED", "PAUSED"] } } });
  const results: { partnerId: string; revenueCents: number; shareCents: number }[] = [];

  for (const p of partners) {
    const revenueCents =
      p.type === "CREATOR"
        ? await creatorRevenue(p.id, p.months, monthKey)
        : await introducerRevenue(p.id, settings.introducerMonths, monthKey);
    const share = shareCents(revenueCents, p.shareBps);
    const existing = await db.partnerEarning.findUnique({
      where: { partnerId_month: { partnerId: p.id, month: monthKey } },
    });
    if (existing?.paidAt) continue;
    if (!existing && revenueCents === 0) continue;
    const holdUntil = addDays(end, settings.payoutHoldDays);
    await db.partnerEarning.upsert({
      where: { partnerId_month: { partnerId: p.id, month: monthKey } },
      create: { partnerId: p.id, month: monthKey, revenueCents, shareCents: share, holdUntil },
      update: { revenueCents, shareCents: share, holdUntil },
    });
    results.push({ partnerId: p.id, revenueCents, shareCents: share });
  }
  return results;
}

/** Unpaid earnings whose hold is over, and whether they reach the payout minimum. */
export async function payableFor(partnerId: string, now = new Date()) {
  const minimum = (await getAllSettings(db)).payoutMinimumCents;
  const rows = await db.partnerEarning.findMany({
    where: { partnerId, paidAt: null },
    orderBy: { month: "asc" },
  });
  const due = rows.filter((r) => r.holdUntil <= now);
  const onHold = rows.filter((r) => r.holdUntil > now);
  const dueCents = due.reduce((s, r) => s + r.shareCents, 0);
  return {
    due,
    dueCents,
    onHoldCents: onHold.reduce((s, r) => s + r.shareCents, 0),
    payable: dueCents >= minimum && dueCents > 0,
    minimumCents: minimum,
    nextReleaseAt: onHold[0]?.holdUntil ?? null,
  };
}

/** Admin marks a partner's due earnings as paid (all months past their hold). */
export async function markPartnerPaid(partnerId: string, adminId: string, now = new Date()) {
  const { due, dueCents, payable } = await payableFor(partnerId, now);
  if (!payable) throw new AppError("NOTHING_TO_PAY");
  const ids = await transaction(async (tx) => {
    const partner = await tx.partner.findUnique({
      where: { id: partnerId },
      include: { user: true },
    });
    if (!partner) throw new AppError("PARTNER_NOT_FOUND");
    const updated = await tx.partnerEarning.updateMany({
      where: { id: { in: due.map((d) => d.id) }, paidAt: null },
      data: { paidAt: now, paidById: adminId },
    });
    if (updated.count !== due.length) throw new AppError("NOTHING_TO_PAY");
    await audit(tx, adminId, "partner.paid", `partner:${partnerId}`, {
      cents: dueCents,
      months: due.map((d) => d.month),
    });
    const months = due.map((d) => formatMonthKey(d.month));
    const label = months.length === 1 ? months[0] : `${months[0]} to ${months[months.length - 1]}`;
    if (!partner.user) return [];
    return [
      await queueMessage(tx, {
        to: partner.user.phone,
        template: "partner_paid",
        vars: { amount: (dueCents / 100).toFixed(2), month: label },
      }),
    ];
  });
  await dispatch(ids);
  return { paidCents: dueCents, label: usd(dueCents) };
}
