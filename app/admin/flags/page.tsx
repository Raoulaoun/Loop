import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { disputeAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import { DoneNotice, Chip, Empty, PageTitle, SectionTitle, Table } from "@/components/ui";
import { db } from "@/lib/db";
import { DISPUTE_REASONS } from "@/lib/disputes";
import { usd } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Flagged leads" };

const include = {
  lead: {
    include: {
      store: { select: { id: true, name: true } },
      member: { include: { user: { select: { name: true, phone: true } } } },
      ledger: { where: { type: "LEAD_CHARGE" as const } },
    },
  },
};

/** Board J · Flagged leads. */
export default async function FlagsPage({ searchParams }: PageProps<"/admin/flags">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const [open, decided] = await Promise.all([
    db.dispute.findMany({ where: { status: "OPEN" }, include, orderBy: { createdAt: "asc" } }),
    db.dispute.findMany({
      where: { status: { not: "OPEN" } },
      include,
      orderBy: { decidedAt: "desc" },
      take: 15,
    }),
  ]);
  // How many leads each member has had flagged, across stores (spots bad numbers and abuse).
  const memberIds = [...new Set(open.map((d) => d.lead.memberId))];
  const history = new Map<string, number>();
  if (memberIds.length) {
    const all = await db.dispute.findMany({
      where: { lead: { memberId: { in: memberIds } } },
      select: { lead: { select: { memberId: true } } },
    });
    for (const d of all) history.set(d.lead.memberId, (history.get(d.lead.memberId) ?? 0) + 1);
  }
  const storeFlags = await db.dispute.groupBy({ by: ["status"], _count: true });

  return (
    <>
      <PageTitle
        title="Flagged leads"
        sub={`Accepting refunds the charge, same cash and bonus split. ${storeFlags.map((s) => `${s._count} ${s.status.toLowerCase()}`).join(" · ")}`}
      />
      <DoneNotice value={sp.done} />
      <section className="flex flex-col gap-3">
        <SectionTitle>Open</SectionTitle>
        {open.length === 0 ? (
          <Empty>No open flags.</Empty>
        ) : (
          <Table head={["Store", "Member", "Reason", "Charge", "Lead date", "Flagged", ""]}>
            {open.map((d) => {
              const charge = d.lead.ledger[0];
              const flagsForMember = history.get(d.lead.memberId) ?? 1;
              return (
                <tr key={d.id}>
                  <td>
                    <Link href={`/admin/stores/${d.lead.store.id}`}>{d.lead.store.name}</Link>
                  </td>
                  <td>
                    {d.lead.member.user.name ?? "–"}
                    <br />
                    <span className="text-muted text-xs">
                      {formatPhone(d.lead.member.user.phone)}
                    </span>
                    {flagsForMember > 1 && (
                      <>
                        {" "}
                        <Chip tone="amber">{flagsForMember} flags</Chip>
                      </>
                    )}
                  </td>
                  <td>
                    {DISPUTE_REASONS[d.reason]}
                    {d.note && <p className="text-muted text-xs">{d.note}</p>}
                  </td>
                  <td>{charge ? usd(-charge.amountCents) : usd(d.lead.priceCents)}</td>
                  <td className="text-muted">{formatDateTime(d.lead.createdAt)}</td>
                  <td className="text-muted">{formatDateTime(d.createdAt)}</td>
                  <td>
                    <ActionForm action={disputeAction}>
                      <input type="hidden" name="disputeId" value={d.id} />
                      <div className="flex gap-2">
                        <SubmitButton name="decision" value="accept" size="sm">
                          Accept
                        </SubmitButton>
                        <SubmitButton name="decision" value="reject" size="sm" variant="danger">
                          Reject
                        </SubmitButton>
                      </div>
                    </ActionForm>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <SectionTitle>Decided</SectionTitle>
        {decided.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <Table head={["Store", "Member", "Reason", "Result", "When"]}>
            {decided.map((d) => (
              <tr key={d.id}>
                <td>{d.lead.store.name}</td>
                <td>{d.lead.member.user.name ?? "–"}</td>
                <td>{DISPUTE_REASONS[d.reason]}</td>
                <td>
                  <Chip tone={d.status === "ACCEPTED" ? "green" : "red"}>
                    {d.status === "ACCEPTED"
                      ? d.decidedById
                        ? "Accepted"
                        : "Auto-accepted"
                      : "Rejected"}
                  </Chip>
                </td>
                <td className="text-muted">{d.decidedAt ? formatDateTime(d.decidedAt) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
