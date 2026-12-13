import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { creditLineAction, manualTopupAction, topupDecisionAction } from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  DoneNotice,
  Card,
  Checkbox,
  Chip,
  Empty,
  Field,
  Input,
  PageTitle,
  SectionTitle,
  Select,
  Table,
} from "@/components/ui";
import { db } from "@/lib/db";
import { PAYMENT_METHODS } from "@/lib/ledger/credit";
import { usd } from "@/lib/money";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Payments" };

/** Board I · Payments. */
export default async function PaymentsPage({ searchParams }: PageProps<"/admin/payments">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const [waiting, done, stores] = await Promise.all([
    db.topupRequest.findMany({
      where: { status: "REPORTED" },
      include: { store: true },
      orderBy: { createdAt: "asc" },
    }),
    db.topupRequest.findMany({
      where: { status: { not: "REPORTED" } },
      include: { store: true },
      orderBy: { confirmedAt: "desc" },
      take: 15,
    }),
    db.store.findMany({
      where: { status: { not: "UNVERIFIED" } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  const method = (m: string) => PAYMENT_METHODS[m as keyof typeof PAYMENT_METHODS] ?? m;

  const storeSelect = (
    <Select name="storeId" defaultValue="" aria-label="Store">
      <option value="" disabled>
        Store
      </option>
      {stores.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </Select>
  );

  return (
    <>
      <PageTitle
        title="Payments"
        sub="Confirm a payment only once the money is in Loop's account."
      />
      <DoneNotice value={sp.done} />
      <section className="flex flex-col gap-3">
        <SectionTitle>Waiting for confirmation</SectionTitle>
        {waiting.length === 0 ? (
          <Empty>No payments waiting.</Empty>
        ) : (
          <Table head={["Reference", "Store", "Paid", "Credit", "Method", "Reported", ""]}>
            {waiting.map((t) => (
              <tr key={t.id}>
                <td className="font-mono font-medium">{t.reference}</td>
                <td>
                  <Link href={`/admin/stores/${t.storeId}`}>{t.store.name}</Link>
                </td>
                <td className="font-medium">{usd(t.packPayCents)}</td>
                <td>{usd(t.packCreditCents)}</td>
                <td>{method(t.method)}</td>
                <td className="text-muted">{formatDateTime(t.createdAt)}</td>
                <td>
                  <ActionForm action={topupDecisionAction} className="flex flex-col gap-2">
                    <input type="hidden" name="topupId" value={t.id} />
                    <div className="flex gap-2">
                      <SubmitButton name="decision" value="confirm" size="sm">
                        Confirm
                      </SubmitButton>
                      <SubmitButton name="decision" value="not_received" size="sm" variant="danger">
                        Not received
                      </SubmitButton>
                    </div>
                  </ActionForm>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <SectionTitle>Record a payment</SectionTitle>
          <p className="text-muted text-sm">
            For money received without a request, such as cash collected in person.
          </p>
          <ActionForm
            action={manualTopupAction}
            resetOnSuccess
            className="grid gap-3 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              {storeSelect}
              <FieldError name="storeId" />
            </div>
            <Field label="Paid ($)" htmlFor="pay">
              <Input id="pay" name="pay" inputMode="decimal" />
              <FieldError name="pay" />
            </Field>
            <Field
              label="Credit ($)"
              htmlFor="credit"
              hint="Above the amount paid adds bonus credit."
            >
              <Input id="credit" name="credit" inputMode="decimal" />
              <FieldError name="credit" />
            </Field>
            <div className="sm:col-span-2">
              <Select name="method" defaultValue="" aria-label="Method">
                <option value="" disabled>
                  Method
                </option>
                {Object.entries(PAYMENT_METHODS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
              <FieldError name="method" />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton>Record payment</SubmitButton>
            </div>
          </ActionForm>
        </Card>

        <Card className="flex flex-col gap-4">
          <SectionTitle>Founding credit or adjustment</SectionTitle>
          <p className="text-muted text-sm">
            Founding credit is free credit, spent after cash. Adjustments can be negative (−5.00)
            and need a note.
          </p>
          <ActionForm
            action={creditLineAction}
            resetOnSuccess
            className="grid gap-3 sm:grid-cols-2"
          >
            <div className="sm:col-span-2">
              {storeSelect}
              <FieldError name="storeId" />
            </div>
            <Select name="kind" defaultValue="FOUNDING" aria-label="Type">
              <option value="FOUNDING">Founding credit</option>
              <option value="ADJUSTMENT">Adjustment</option>
            </Select>
            <div>
              <Input
                name="amount"
                inputMode="decimal"
                placeholder="Amount ($)"
                aria-label="Amount in dollars"
              />
              <FieldError name="amount" />
            </div>
            <div className="sm:col-span-2">
              <Input
                name="note"
                placeholder="Note (shown in the store's history)"
                maxLength={200}
                aria-label="Note"
              />
            </div>
            <div className="sm:col-span-2">
              <Checkbox
                name="isCash"
                label="A positive amount is real money received (cash, not bonus)"
              />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton variant="secondary">Add line</SubmitButton>
            </div>
          </ActionForm>
        </Card>
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>Recently handled</SectionTitle>
        {done.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <Table head={["Reference", "Store", "Paid", "Credit", "Result", "When"]}>
            {done.map((t) => (
              <tr key={t.id}>
                <td className="font-mono">{t.reference}</td>
                <td>{t.store.name}</td>
                <td>{usd(t.packPayCents)}</td>
                <td>{usd(t.packCreditCents)}</td>
                <td>
                  <Chip tone={t.status === "CONFIRMED" ? "green" : "red"}>
                    {t.status === "CONFIRMED" ? "Confirmed" : "Not received"}
                  </Chip>
                </td>
                <td className="text-muted">{t.confirmedAt ? formatDateTime(t.confirmedAt) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
