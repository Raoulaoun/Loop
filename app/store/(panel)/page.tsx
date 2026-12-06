import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ButtonLink,
  Card,
  Empty,
  Notice,
  PageTitle,
  Progress,
  SectionTitle,
  Stat,
  Table,
} from "@/components/ui";
import { ChristmasBanner } from "@/components/christmas";
import { ShareButton } from "@/components/forms";
import { requireStore } from "@/lib/auth";
import { linkSignups, shopLink } from "@/lib/stores/link";
import { christmasLeadCount, getChristmasWindow, phaseOf } from "@/lib/christmas";
import { appNow } from "@/lib/clock";
import { db } from "@/lib/db";
import { getStoreMoney } from "@/lib/ledger";
import { usd } from "@/lib/money";
import { perkTitle } from "@/lib/perks/format";
import { shortName, storeLeads } from "@/lib/stores/leads";
import { beirutMonthRange, formatDay, greeting } from "@/lib/time";

export const metadata: Metadata = { title: "Overview" };

/** Board C · Overview. */
export default async function StoreOverview() {
  const { user, store: s, role } = await requireStore({ ownerOnly: false });
  if (role !== "STORE_OWNER") redirect("/store/validate");
  if (s.status === "SETTING_UP" || s.status === "IN_REVIEW") redirect("/store/setup");
  const store = await db.store.findUniqueOrThrow({ where: { id: s.id } });
  const now = await appNow();
  const { start, end } = beirutMonthRange(now);
  const [money, leadsMonth, leadsTotal, used, recent, livePerks, w, freeLeads] = await Promise.all([
    getStoreMoney(db, store.id, now),
    db.lead.count({ where: { storeId: store.id, createdAt: { gte: start, lt: end } } }),
    db.lead.count({ where: { storeId: store.id } }),
    db.claim.aggregate({
      where: { storeId: store.id, status: "USED", usedAt: { gte: start } },
      _count: true,
      _sum: { orderTotalCents: true },
    }),
    storeLeads(store.id, { take: 5 }),
    db.perk.count({ where: { storeId: store.id, status: "LIVE" } }),
    getChristmasWindow(db),
    christmasLeadCount(db, store.id),
  ]);
  const signups = await linkSignups(store.id);
  const link = shopLink(store.slug);
  const phase = phaseOf(w, now);
  const leadsLeft = Math.floor(money.available / store.leadPriceCents);

  return (
    <>
      <PageTitle
        title={`${greeting(now)}, ${user.name?.split(" ")[0] ?? "there"}`}
        sub={`${store.name} this month`}
        action={<ButtonLink href="/store/validate">Validate a code</ButtonLink>}
      />

      <ChristmasBanner w={w} now={now} />
      {store.status === "PAUSED" && store.pauseReason === "BALANCE" && (
        <Notice tone="warn">
          Your perks are paused: your credit has run out. <Link href="/store/balance">Top up</Link>{" "}
          to go live again.
        </Notice>
      )}
      {store.status === "PAUSED" && store.pauseReason === "BUDGET" && (
        <Notice tone="warn">
          Your perks are paused: you&apos;ve reached this month&apos;s budget.{" "}
          <Link href="/store/balance">Raise it</Link> or wait for the 1st.
        </Notice>
      )}
      {store.status === "PAUSED" && store.pauseReason === "ADMIN" && (
        <Notice tone="warn">Loop has paused your perks. Contact us on WhatsApp.</Notice>
      )}
      {store.status === "SUSPENDED" && (
        <Notice tone="error">This store is suspended. Contact Loop on WhatsApp.</Notice>
      )}
      {store.status === "LIVE" && livePerks === 0 && (
        <Notice>
          No perk is live, so members can&apos;t find you.{" "}
          <Link href="/store/perks">Add or resume a perk</Link>.
        </Notice>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          dark
          label="Balance"
          value={usd(money.available)}
          sub={`About ${leadsLeft} more leads`}
        />
        <Stat
          label="New leads this month"
          value={leadsMonth}
          sub={`${leadsTotal} in total • ${phase === "during" ? `free until ${w.lastLabel}` : `${usd(store.leadPriceCents)} each`}`}
        />
        <Stat label="Codes used" value={used._count} sub="this month" />
        <Stat
          label="Sales with Loop"
          value={usd(used._sum.orderTotalCents ?? 0, { compact: true })}
          sub="order totals entered"
        />
      </div>

      {(phase === "during" || freeLeads > 0) && (
        <Card className="bg-mint flex flex-col gap-1" data-christmas-leads={freeLeads}>
          <p className="text-lg font-medium">Free Christmas leads: {freeLeads}</p>
          <p className="text-ink-2 text-sm">
            {phase === "after"
              ? `Free from ${w.firstLabel} to ${w.lastLabel}. No credit used.`
              : `Free until ${w.lastLabel}. No credit used.`}
          </p>
        </Card>
      )}

      <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-lg font-medium" data-link-signups={signups.total}>
            Sign-ups from your link: {signups.total}
          </p>
          <p className="text-muted mt-1 text-sm">
            Share it with your customers. Whoever joins with it can hear from you, and their leads
            at your store are always free. <Link href="/store/leads?tab=link">See them</Link>
          </p>
          <p className="text-ink-2 mt-2 font-mono text-sm break-all">{link}</p>
        </div>
        <ShareButton
          text={`Join Loop with ${store.name} and get member perks`}
          url={link}
          label="Share your link"
        />
      </Card>

      {store.monthlyCapCents && (
        <Card className="flex flex-col gap-2">
          <div className="flex justify-between text-sm">
            <span>Monthly budget</span>
            <span className="text-muted">
              {usd(money.monthSpend)} of {usd(store.monthlyCapCents)}
            </span>
          </div>
          <Progress value={money.monthSpend} max={store.monthlyCapCents} />
        </Card>
      )}

      <Card className="flex flex-col gap-4">
        <SectionTitle action={<Link href="/store/leads">All leads →</Link>}>
          Latest leads
        </SectionTitle>
        {recent.length === 0 ? (
          <Empty>
            No leads yet. They appear here when a member claims your perk and lets you contact them.
          </Empty>
        ) : (
          <Table head={["Member", "Perk", "When"]}>
            {recent.map((l) => (
              <tr key={l.id}>
                <td className="font-medium">{shortName(l.member.user.name)}</td>
                <td className="text-muted">{perkTitle(l.claim.perk)}</td>
                <td className="text-muted">{formatDay(l.createdAt, now)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {money.pendingCharges > 0 && (
        <p className="text-muted text-sm">
          {usd(money.pendingCharges)} of charges are pending: you can flag a lead within 7 days.{" "}
          <Link href="/store/leads">See leads</Link>
        </p>
      )}
    </>
  );
}
