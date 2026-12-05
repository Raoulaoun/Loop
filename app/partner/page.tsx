import type { Metadata } from "next";
import { CopyButton, ShareButton } from "@/components/forms";
import { PanelFrame } from "@/components/shells";
import { Card, Empty, Notice, PageTitle, SectionTitle, Stat, Table } from "@/components/ui";
import { requirePartner } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { payableFor } from "@/lib/partners/earnings";
import { partnerLink } from "@/lib/partners/manage";
import { beirutMonthRange, formatDate, formatMonthKey } from "@/lib/time";

export const metadata: Metadata = { title: "Partner dashboard" };

/** Partner dashboard: totals only, never members' details. */
export default async function PartnerPage() {
  const user = await requirePartner();
  const partner = await db.partner.findUniqueOrThrow({ where: { userId: user.id } });
  const now = new Date();
  const { start } = beirutMonthRange(now);
  const intro = partner.type === "STORE_INTRODUCER";
  const [signups, signupsMonth, active, stores, liveStores, earnings, pay] = await Promise.all([
    db.member.count({ where: { partnerId: partner.id } }),
    db.member.count({ where: { partnerId: partner.id, joinedAt: { gte: start } } }),
    db.member.count({ where: { partnerId: partner.id, activatedAt: { not: null } } }),
    db.store.count({ where: { introducerId: partner.id } }),
    db.store.count({ where: { introducerId: partner.id, status: { in: ["LIVE", "PAUSED"] } } }),
    db.partnerEarning.findMany({
      where: { partnerId: partner.id },
      orderBy: { month: "desc" },
      take: 12,
    }),
    payableFor(partner.id, now),
  ]);
  const paidTotal = earnings.filter((e) => e.paidAt).reduce((s, e) => s + e.shareCents, 0);
  const link = partnerLink(partner.code ?? "");
  const pct = (partner.shareBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

  return (
    <PanelFrame area="Partners" nav={[{ href: "/partner", label: "Dashboard", exact: true }]}>
      <PageTitle
        title={partner.displayName}
        sub={
          intro
            ? `You earn ${pct}% of cash top-ups from stores you introduce, for ${partner.months} months after each goes live.`
            : `You earn ${pct}% of lead revenue from members who join with your code, for ${partner.months} months after each joins.`
        }
      />
      {partner.status === "PAUSED" && (
        <Notice tone="warn">
          Your partnership is paused: new sign-ups with your code aren&apos;t counted. Contact Loop.
        </Notice>
      )}
      {partner.status === "APPLIED" && (
        <Notice>Your application is being reviewed. We&apos;ll message you on WhatsApp.</Notice>
      )}

      {partner.code && (
        <Card className="bg-mint flex flex-col gap-4">
          <SectionTitle>{intro ? "Your introducer code" : "Your code and link"}</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
            <span className="font-mono text-2xl font-medium tracking-wider">{partner.code}</span>
            <CopyButton text={partner.code} />
          </div>
          {intro ? (
            <p className="text-muted text-sm">
              Stores type this code in &ldquo;Introduced by&rdquo; when they sign up at{" "}
              {process.env.APP_URL ?? ""}/store/signup.
            </p>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm break-all">{link}</span>
              <div className="flex gap-2">
                <CopyButton text={link} label="Copy link" />
                <ShareButton
                  text={`Get free perks at stores across Lebanon with Loop. Use my code ${partner.code}.`}
                  url={link}
                />
              </div>
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          dark
          label="Ready to pay"
          value={usd(pay.dueCents)}
          sub={
            pay.payable
              ? "Paid in the next payout"
              : `Paid from ${usd(pay.minimumCents, { compact: true })}`
          }
        />
        <Stat
          label="On hold"
          value={usd(pay.onHoldCents)}
          sub={
            pay.nextReleaseAt
              ? `Released ${formatDate(pay.nextReleaseAt, now)}`
              : "Held 30 days for refunds"
          }
        />
        {intro ? (
          <>
            <Stat label="Stores introduced" value={stores} sub={`${liveStores} live`} />
            <Stat label="Paid so far" value={usd(paidTotal)} />
          </>
        ) : (
          <>
            <Stat label="Sign-ups" value={signups} sub={`+${signupsMonth} this month`} />
            <Stat label="Active members" value={active} sub="claimed at least one perk" />
          </>
        )}
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>Earnings</SectionTitle>
        {earnings.length === 0 ? (
          <Empty>Earnings are worked out on the 2nd of each month for the month before.</Empty>
        ) : (
          <Table head={["Month", intro ? "Top-ups" : "Lead revenue", "Your share", "Status"]}>
            {earnings.map((e) => (
              <tr key={e.id}>
                <td>{formatMonthKey(e.month)}</td>
                <td>{usd(e.revenueCents)}</td>
                <td className="font-medium">{usd(e.shareCents)}</td>
                <td className="text-muted">
                  {e.paidAt
                    ? `Paid ${formatDate(e.paidAt, now)}`
                    : e.holdUntil > now
                      ? `On hold until ${formatDate(e.holdUntil, now)}`
                      : "Due"}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </PanelFrame>
  );
}
