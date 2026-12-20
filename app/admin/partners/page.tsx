import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import {
  approvePartnerAction,
  partnerStatusAction,
  partnerTermsAction,
  payPartnerAction,
} from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  DoneNotice,
  Card,
  Chip,
  Empty,
  Input,
  PageTitle,
  SectionTitle,
  Table,
} from "@/components/ui";
import { normalizePartnerCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { payableFor } from "@/lib/partners/earnings";
import { formatPhone } from "@/lib/phone";
import { getAllSettings } from "@/lib/settings";
import { formatDate, formatDateTime, formatMonthKey } from "@/lib/time";

export const metadata: Metadata = { title: "Partners" };

const pct = (bps: number) => (bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

/** Board K · Partners and payouts. */
export default async function PartnersPage({ searchParams }: PageProps<"/admin/partners">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const now = new Date();
  const [applied, partners, settings, earnings] = await Promise.all([
    db.partner.findMany({
      where: { status: "APPLIED" },
      include: { user: true },
      orderBy: { createdAt: "asc" },
    }),
    db.partner.findMany({
      where: { status: { in: ["APPROVED", "PAUSED"] } },
      include: {
        user: true,
        _count: { select: { members: true, introducedStores: true } },
      },
      orderBy: { createdAt: "asc" },
    }),
    getAllSettings(db),
    db.partnerEarning.findMany({
      include: { partner: { select: { displayName: true } } },
      orderBy: [{ month: "desc" }, { shareCents: "desc" }],
      take: 24,
    }),
  ]);
  const active = new Map(
    (
      await db.member.groupBy({
        by: ["partnerId"],
        where: { partnerId: { in: partners.map((p) => p.id) }, activatedAt: { not: null } },
        _count: true,
      })
    ).map((r) => [r.partnerId, r._count]),
  );
  const payouts = new Map(
    await Promise.all(partners.map(async (p) => [p.id, await payableFor(p.id, now)] as const)),
  );

  return (
    <>
      <PageTitle
        title="Partners"
        sub={`Payouts: minimum ${usd(settings.payoutMinimumCents, { compact: true })}, held ${settings.payoutHoldDays} days after month end. Earnings are worked out on the 2nd.`}
      />
      <DoneNotice value={sp.done} />

      <section className="flex flex-col gap-3">
        <SectionTitle>Applications</SectionTitle>
        {applied.length === 0 ? (
          <Empty>No applications waiting.</Empty>
        ) : (
          applied.map((p) => {
            const intro = p.type === "STORE_INTRODUCER";
            return (
              <Card key={p.id} className="flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-medium">{p.displayName}</p>
                    <p className="text-muted text-sm">
                      {intro ? "Store introducer" : "Creator"} · {p.user?.name ?? "–"} ·{" "}
                      {p.user ? formatPhone(p.user.phone) : "–"} · applied{" "}
                      {formatDate(p.createdAt, now)}
                    </p>
                    {p.link && (
                      <p className="text-sm">
                        <a
                          href={/^https?:\/\//.test(p.link) ? p.link : `https://${p.link}`}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                        >
                          {p.link}
                        </a>
                      </p>
                    )}
                    {p.audience && <p className="text-muted mt-1 text-sm">{p.audience}</p>}
                  </div>
                  <ActionForm action={partnerStatusAction}>
                    <input type="hidden" name="partnerId" value={p.id} />
                    <SubmitButton name="status" value="DECLINED" variant="danger" size="sm">
                      Decline
                    </SubmitButton>
                  </ActionForm>
                </div>
                <ActionForm
                  action={approvePartnerAction}
                  className="grid items-end gap-3 sm:grid-cols-[1fr_8rem_8rem_auto]"
                >
                  <input type="hidden" name="partnerId" value={p.id} />
                  <label className="flex flex-col gap-1 text-sm">
                    Code
                    <Input
                      name="code"
                      defaultValue={normalizePartnerCode(p.displayName).slice(0, 20)}
                      maxLength={20}
                    />
                    <FieldError name="code" />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Share %
                    <Input
                      name="share"
                      inputMode="decimal"
                      defaultValue={pct(
                        intro ? settings.introducerShareBps : settings.partnerShareBps,
                      )}
                    />
                    <FieldError name="share" />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    Months
                    <Input
                      name="months"
                      inputMode="numeric"
                      defaultValue={intro ? settings.introducerMonths : settings.partnerMonths}
                    />
                  </label>
                  <SubmitButton>Approve</SubmitButton>
                </ActionForm>
                <p className="text-muted text-xs">
                  {intro
                    ? "Introducers earn this share of cash top-ups by the stores they introduce, for this many months after each store goes live."
                    : "Creators earn this share of lead revenue from members who joined with their code, for this many months after each member joined."}
                </p>
              </Card>
            );
          })
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Partners and promoters</SectionTitle>
        <p className="text-muted text-sm">
          Promoter codes made by agents show here too. Pausing a code stops new sign-ups being
          credited to it; members who already joined with it stay credited.
        </p>
        {partners.length === 0 ? (
          <Empty>No approved partners yet.</Empty>
        ) : (
          <Table head={["Partner", "Code", "Terms", "Brought", "Due now", "On hold", ""]}>
            {partners.map((p) => {
              const pay = payouts.get(p.id)!;
              const intro = p.type === "STORE_INTRODUCER";
              return (
                <tr key={p.id}>
                  <td>
                    <span className="font-medium">{p.displayName}</span>{" "}
                    {p.status === "PAUSED" && <Chip tone="grey">Paused</Chip>}
                    <br />
                    <span className="text-muted text-xs">
                      {intro ? "Introducer" : "Creator"} ·{" "}
                      {p.user ? formatPhone(p.user.phone) : "no account"}
                      {p.instagram && (
                        <>
                          {" · "}
                          <a
                            href={`https://instagram.com/${p.instagram}`}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                          >
                            @{p.instagram}
                          </a>
                        </>
                      )}
                      <br />
                      {p.createdBy?.startsWith("agent:")
                        ? `Made by ${p.createdBy.slice(6)}`
                        : "Applied on /earn"}{" "}
                      · {formatDateTime(p.createdAt)}
                    </span>
                  </td>
                  <td className="font-mono">{p.code}</td>
                  <td>
                    <details>
                      <summary className="cursor-pointer">
                        {pct(p.shareBps)}% · {p.months} mo
                      </summary>
                      <ActionForm action={partnerTermsAction} className="mt-2 flex flex-col gap-2">
                        <input type="hidden" name="partnerId" value={p.id} />
                        <Input
                          name="share"
                          defaultValue={pct(p.shareBps)}
                          aria-label="Share %"
                          className="h-9"
                        />
                        <Input
                          name="months"
                          defaultValue={p.months}
                          aria-label="Months"
                          className="h-9"
                        />
                        <SubmitButton size="sm" variant="secondary">
                          Save
                        </SubmitButton>
                      </ActionForm>
                    </details>
                  </td>
                  <td>
                    {intro
                      ? `${p._count.introducedStores} stores`
                      : `${p._count.members} joined · ${active.get(p.id) ?? 0} claimed`}
                  </td>
                  <td className={pay.payable ? "text-emerald font-medium" : ""}>
                    {usd(pay.dueCents)}
                  </td>
                  <td className="text-muted">{usd(pay.onHoldCents)}</td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      {pay.payable && (
                        <ActionForm action={payPartnerAction}>
                          <input type="hidden" name="partnerId" value={p.id} />
                          <SubmitButton size="sm">Mark paid</SubmitButton>
                        </ActionForm>
                      )}
                      <ActionForm action={partnerStatusAction}>
                        <input type="hidden" name="partnerId" value={p.id} />
                        <SubmitButton
                          name="status"
                          value={p.status === "PAUSED" ? "APPROVED" : "PAUSED"}
                          size="sm"
                          variant="secondary"
                        >
                          {p.status === "PAUSED" ? "Resume" : "Pause"}
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Earnings by month</SectionTitle>
        {earnings.length === 0 ? (
          <Empty>No earnings worked out yet.</Empty>
        ) : (
          <Table head={["Month", "Partner", "Revenue", "Share", "Paid"]}>
            {earnings.map((e) => (
              <tr key={e.id}>
                <td>{formatMonthKey(e.month)}</td>
                <td>{e.partner.displayName}</td>
                <td>{usd(e.revenueCents)}</td>
                <td className="font-medium">{usd(e.shareCents)}</td>
                <td className="text-muted">
                  {e.paidAt
                    ? formatDate(e.paidAt, now)
                    : e.holdUntil > now
                      ? `on hold until ${formatDate(e.holdUntil, now)}`
                      : "due"}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
