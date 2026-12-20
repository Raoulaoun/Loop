import type { Metadata } from "next";
import Link from "next/link";
import { DemoAdminCard } from "@/components/demo";
import { Card, PageTitle, SectionTitle, Stat, Table } from "@/components/ui";
import { adminQueues } from "@/lib/admin/counts";
import { isViewerOnly, requireAdminArea } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { beirutMonthRange, formatDateTime, greeting } from "@/lib/time";

export const metadata: Metadata = { title: "Admin" };

type MoneyRow = {
  leadcash: bigint | null;
  leadall: bigint | null;
  topups: bigint | null;
  liability: bigint | null;
};

/** Board G · Admin overview. */
export default async function AdminOverview() {
  const me = await requireAdminArea();
  // Viewers (read-only): the numbers only, without queues, demo tools or the activity log.
  const viewer = isViewerOnly(me);
  const now = new Date();
  const { start, end } = beirutMonthRange(now);
  const [q, members, newMembers, active, live, paused, leads, money, recent] = await Promise.all([
    adminQueues(),
    db.member.count({ where: { user: { deletedAt: null } } }),
    db.member.count({ where: { joinedAt: { gte: start, lt: end } } }),
    db.member.count({ where: { activatedAt: { not: null }, user: { deletedAt: null } } }),
    db.store.count({ where: { status: "LIVE" } }),
    db.store.count({ where: { status: "PAUSED" } }),
    db.lead.count({ where: { createdAt: { gte: start, lt: end } } }),
    db.$queryRaw<MoneyRow[]>`
      SELECT
        -SUM(CASE WHEN type IN ('LEAD_CHARGE','REFUND') AND "createdAt" >= ${start} AND "createdAt" < ${end} THEN "cashCents" ELSE 0 END) AS leadcash,
        -SUM(CASE WHEN type IN ('LEAD_CHARGE','REFUND') AND "createdAt" >= ${start} AND "createdAt" < ${end} THEN "amountCents" ELSE 0 END) AS leadall,
        SUM(CASE WHEN type = 'TOPUP' AND "createdAt" >= ${start} AND "createdAt" < ${end} THEN "cashCents" ELSE 0 END) AS topups,
        SUM("amountCents") AS liability
      FROM "LedgerEntry" WHERE status <> 'VOID'`,
    viewer ? [] : db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 12 }),
  ]);
  const m = money[0];
  const num = (v: bigint | null) => Number(v ?? 0);
  const queues = [
    { href: "/admin/review", label: "Waiting for review", n: q.review },
    { href: "/admin/payments", label: "Payments to confirm", n: q.payments },
    { href: "/admin/flags", label: "Open flags", n: q.flags },
    { href: "/admin/partners", label: "Partner applications", n: q.applications },
    { href: "/admin/signups", label: "Stores from agents to publish", n: q.agentDrafts },
  ];

  return (
    <>
      <PageTitle
        title={`${greeting(now)}, ${me.name?.split(" ")[0] ?? "admin"}`}
        sub="Loop this month"
      />
      {!viewer && <DemoAdminCard />}
      {!viewer && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {queues.map((x) => (
            <Link
              key={x.href}
              href={x.href}
              className="border-mint-line text-ink hover:border-emerald hover:text-ink rounded-2xl border bg-white p-4.5 no-underline"
            >
              <p className="text-muted text-[13px]">{x.label}</p>
              <p
                className={
                  x.n
                    ? "text-emerald mt-1.5 text-[28px] font-medium"
                    : "mt-1.5 text-[28px] font-medium"
                }
              >
                {x.n}
              </p>
            </Link>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          dark
          label="Lead revenue"
          value={usd(num(m.leadcash), { compact: true })}
          sub={`cash, net of refunds · ${usd(num(m.leadall), { compact: true })} counting bonus credit`}
        />
        <Stat
          label="Top-ups confirmed"
          value={usd(num(m.topups), { compact: true })}
          sub="cash, this month"
        />
        <Stat label="Leads" value={leads} sub="this month" />
        <Stat
          label="Credit held for stores"
          value={usd(num(m.liability), { compact: true })}
          sub="all unspent balances"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Members"
          value={members.toLocaleString("en-US")}
          sub={`+${newMembers} this month`}
        />
        <Stat
          label="Active members"
          value={active.toLocaleString("en-US")}
          sub="claimed at least once"
        />
        <Stat label="Live stores" value={live} sub={`${paused} paused`} />
        <Stat
          label="Activation"
          value={members ? `${Math.round((active / members) * 100)}%` : "–"}
          sub="active ÷ members"
        />
      </div>
      {!viewer && (
        <Card className="flex flex-col gap-4">
          <SectionTitle>Recent activity</SectionTitle>
          <Table head={["When", "Action", "Target"]}>
            {recent.map((r) => (
              <tr key={r.id}>
                <td className="text-muted whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td className="font-mono text-xs">{r.action}</td>
                <td className="text-muted font-mono text-xs">{r.target}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
