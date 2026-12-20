import { isViewerOnly, requireAdminArea } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { creditLineAction, storeStatusAction, storeUpdateAction } from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  Card,
  Chip,
  DefinitionRow,
  Empty,
  Field,
  Input,
  PageTitle,
  SectionTitle,
  Select,
  Stat,
  StoreStatusChip,
  Table,
  Textarea,
} from "@/components/ui";
import { db } from "@/lib/db";
import { AgentCard } from "./agent-card";
import { getStoreMoney } from "@/lib/ledger";
import { usd } from "@/lib/money";
import { perkTitle } from "@/lib/perks/format";
import { formatPhone } from "@/lib/phone";
import { SELL_TYPES } from "@/lib/stores/signup";
import { beirutMonthRange, formatDate, formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Store details" };

/** Board M · Store details. */
export default async function AdminStorePage({ params }: PageProps<"/admin/stores/[id]">) {
  // Viewers (read-only): no forms, no owner names or numbers, no internal notes.
  const viewer = isViewerOnly(await requireAdminArea());
  const { id } = await params;
  const store = await db.store.findUnique({
    where: { id },
    include: {
      category: true,
      profile: true,
      introducer: true,
      users: { include: { user: true } },
      perks: { orderBy: { createdAt: "desc" } },
      topups: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!store) notFound();
  const now = new Date();
  const { start } = beirutMonthRange(now);
  const [money, ledger, reviews, leadsMonth, leadsAll, used, audits] = await Promise.all([
    getStoreMoney(db, store.id, now),
    db.ledgerEntry.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    db.reviewItem.findMany({
      where: { OR: [{ refId: store.id }, { refId: { in: store.perks.map((p) => p.id) } }] },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    db.lead.count({ where: { storeId: store.id, createdAt: { gte: start } } }),
    db.lead.count({ where: { storeId: store.id } }),
    db.claim.aggregate({
      where: { storeId: store.id, status: "USED" },
      _count: true,
      _sum: { orderTotalCents: true },
    }),
    db.auditLog.findMany({
      where: { target: `store:${store.id}` },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  const statusButtons: { action: string; label: string; show: boolean; danger?: boolean }[] = [
    {
      action: "pause",
      label: "Pause",
      show: store.status === "LIVE" || (store.status === "PAUSED" && store.pauseReason !== "ADMIN"),
    },
    { action: "resume", label: "Lift pause", show: store.status === "PAUSED" },
    { action: "suspend", label: "Suspend", show: store.status !== "SUSPENDED", danger: true },
    { action: "unsuspend", label: "Reinstate", show: store.status === "SUSPENDED" },
  ];

  return (
    <>
      <PageTitle
        title={store.name}
        sub={
          <span className="flex flex-wrap items-center gap-2">
            <StoreStatusChip status={store.status} pauseReason={store.pauseReason} />
            {store.category.name} · {SELL_TYPES.find((t) => t.value === store.sellType)?.label} ·
            joined {formatDate(store.createdAt, now)}
            {store.liveAt ? ` · live since ${formatDate(store.liveAt, now)}` : ""}
          </span>
        }
        action={
          store.status === "LIVE" || store.status === "PAUSED" ? (
            <Link href={`/s/${store.slug}`} target="_blank">
              Public page ↗
            </Link>
          ) : undefined
        }
      />
      <AgentCard storeId={store.id} viewer={viewer} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          dark
          label="Balance"
          value={usd(money.available)}
          sub={`cash ${usd(money.cash)} · bonus ${usd(money.bonus)}`}
        />
        <Stat
          label="Pending charges"
          value={usd(money.pendingCharges)}
          sub={`${usd(money.monthSpend)} spent this month`}
        />
        <Stat label="Leads" value={leadsMonth} sub={`this month · ${leadsAll} in total`} />
        <Stat
          label="Codes used"
          value={used._count}
          sub={`${usd(used._sum.orderTotalCents ?? 0, { compact: true })} sales entered`}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {viewer ? (
          <Card className="flex flex-col gap-1">
            <SectionTitle className="mb-2">Price and budget</SectionTitle>
            <DefinitionRow label="Price per lead">{usd(store.leadPriceCents)}</DefinitionRow>
            <DefinitionRow label="Monthly budget">
              {store.monthlyCapCents ? usd(store.monthlyCapCents) : "No limit"}
            </DefinitionRow>
          </Card>
        ) : (
          <Card className="flex flex-col gap-4">
            <SectionTitle>Status</SectionTitle>
            <ActionForm action={storeStatusAction} className="flex flex-col gap-3">
              <input type="hidden" name="storeId" value={store.id} />
              <Input
                name="reason"
                placeholder="Reason sent to the store (optional)"
                maxLength={200}
                aria-label="Reason"
              />
              <div className="flex flex-wrap gap-2">
                {statusButtons
                  .filter((b) => b.show)
                  .map((b) => (
                    <SubmitButton
                      key={b.action}
                      name="action"
                      value={b.action}
                      variant={b.danger ? "danger" : "secondary"}
                      size="sm"
                    >
                      {b.label}
                    </SubmitButton>
                  ))}
              </div>
            </ActionForm>
            <SectionTitle className="mt-2">Price, budget and notes</SectionTitle>
            <ActionForm action={storeUpdateAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="storeId" value={store.id} />
              <Field
                label="Price per lead ($)"
                htmlFor="price"
                hint={`Category default ${usd(store.category.leadPriceCents)}. New leads only.`}
              >
                <Input
                  id="price"
                  name="price"
                  inputMode="decimal"
                  defaultValue={(store.leadPriceCents / 100).toFixed(2)}
                />
                <FieldError name="price" />
              </Field>
              <Field label="Monthly budget ($)" htmlFor="cap" optional>
                <Input
                  id="cap"
                  name="cap"
                  inputMode="decimal"
                  defaultValue={
                    store.monthlyCapCents ? (store.monthlyCapCents / 100).toFixed(2) : ""
                  }
                  placeholder="No limit"
                />
                <FieldError name="cap" />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Internal notes" htmlFor="notes" hint="Only admins see these.">
                  <Textarea
                    id="notes"
                    name="notes"
                    rows={3}
                    defaultValue={store.internalNotes ?? ""}
                    maxLength={2000}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <SubmitButton variant="secondary">Save</SubmitButton>
              </div>
            </ActionForm>
          </Card>
        )}

        <Card className="flex flex-col gap-1">
          <SectionTitle className="mb-2">Details</SectionTitle>
          {!viewer &&
            store.users.map((u) => (
              <DefinitionRow key={u.userId} label={u.role === "STORE_OWNER" ? "Owner" : "Staff"}>
                {u.user.name} · {u.user.deletedAt ? "deleted" : formatPhone(u.user.phone)}
              </DefinitionRow>
            ))}
          <DefinitionRow label="Receipts to">
            {store.receiptsBy === "EMAIL" ? (viewer ? "Email" : store.invoiceEmail) : "WhatsApp"}
          </DefinitionRow>
          <DefinitionRow label="Registration no.">{store.registrationNo ?? "–"}</DefinitionRow>
          <DefinitionRow label="Introducer">
            {store.introducer
              ? `${store.introducer.displayName} · ${(store.introducer.shareBps / 100).toFixed(2)}%`
              : store.introducerCode
                ? `${store.introducerCode} (no match)`
                : "–"}
          </DefinitionRow>
          <DefinitionRow label="Signed up from (src)">{store.src}</DefinitionRow>
          <DefinitionRow label="Area">{store.profile?.area ?? "–"}</DefinitionRow>
          <DefinitionRow label="Lead alerts">{store.alertsOn ? "On" : "Off"}</DefinitionRow>
          {!viewer && (
            <>
              <SectionTitle className="mt-4 mb-2">Add credit</SectionTitle>
              <ActionForm
                action={creditLineAction}
                resetOnSuccess
                className="grid gap-2 sm:grid-cols-[auto_1fr]"
              >
                <input type="hidden" name="storeId" value={store.id} />
                <Select name="kind" defaultValue="FOUNDING" aria-label="Type">
                  <option value="FOUNDING">Founding</option>
                  <option value="ADJUSTMENT">Adjustment</option>
                </Select>
                <Input
                  name="amount"
                  inputMode="decimal"
                  placeholder="Amount ($), e.g. 10 or -5"
                  aria-label="Amount"
                />
                <div className="sm:col-span-2">
                  <Input name="note" placeholder="Note" maxLength={200} aria-label="Note" />
                  <FieldError name="amount" />
                </div>
                <div className="sm:col-span-2">
                  <SubmitButton variant="secondary" size="sm">
                    Add line
                  </SubmitButton>
                </div>
              </ActionForm>
            </>
          )}
        </Card>
      </div>

      <Card className="flex flex-col gap-3">
        <SectionTitle>Perks</SectionTitle>
        {store.perks.length === 0 ? (
          <Empty>No perks.</Empty>
        ) : (
          <ul className="divide-mint-line flex flex-col divide-y text-sm">
            {store.perks.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>{perkTitle(p)}</span>
                <span className="flex gap-2">
                  {p.pendingJson ? <Chip tone="amber">Edit waiting</Chip> : null}
                  <Chip
                    tone={
                      p.status === "LIVE" ? "green" : p.status === "IN_REVIEW" ? "amber" : "grey"
                    }
                  >
                    {p.status.replace("_", " ").toLowerCase()}
                  </Chip>
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <section className="flex flex-col gap-3">
        <SectionTitle>Ledger</SectionTitle>
        <Table head={["Date", "Type", "Amount", "Cash", "Bonus", "Status", "Note"]}>
          {ledger.map((e) => (
            <tr key={e.id}>
              <td className="text-muted whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
              <td>{e.type.replace("_", " ").toLowerCase()}</td>
              <td className="font-medium">{usd(e.amountCents, { sign: true })}</td>
              <td className="text-muted">{usd(e.cashCents, { sign: true })}</td>
              <td className="text-muted">
                {usd(e.type === "BONUS" || e.type === "FOUNDING" ? e.amountCents : e.bonusCents, {
                  sign: true,
                })}
              </td>
              <td>
                <Chip
                  tone={e.status === "PENDING" ? "amber" : e.status === "VOID" ? "red" : "grey"}
                >
                  {e.status.toLowerCase()}
                </Chip>
              </td>
              <td className="text-muted">{e.note ?? ""}</td>
            </tr>
          ))}
        </Table>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <SectionTitle>Review history</SectionTitle>
          {reviews.length === 0 ? (
            <Empty>None.</Empty>
          ) : (
            <ul className="divide-mint-line flex flex-col divide-y text-sm">
              {reviews.map((r) => (
                <li key={r.id} className="flex justify-between gap-3 py-2.5">
                  <span>
                    {r.kind.toLowerCase()}{" "}
                    {r.note ? <span className="text-muted">· {r.note}</span> : null}
                  </span>
                  <span className="text-muted">
                    {r.status.replace("_", " ").toLowerCase()} ·{" "}
                    {formatDate(r.decidedAt ?? r.createdAt, now)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="flex flex-col gap-3">
          <SectionTitle>Audit log</SectionTitle>
          {audits.length === 0 ? (
            <Empty>None.</Empty>
          ) : (
            <ul className="divide-mint-line flex flex-col divide-y text-sm">
              {audits.map((a) => (
                <li key={a.id} className="flex justify-between gap-3 py-2.5">
                  <span className="font-mono text-xs">{a.action}</span>
                  <span className="text-muted">{formatDateTime(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
