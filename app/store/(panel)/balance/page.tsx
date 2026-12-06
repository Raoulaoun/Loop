import type { Metadata } from "next";
import { storeSettingsAction, topupAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  Card,
  Checkbox,
  Chip,
  type ChipTone,
  Empty,
  Field,
  Input,
  PageTitle,
  Progress,
  SectionTitle,
  Stat,
  Table,
} from "@/components/ui";
import { ChristmasBanner } from "@/components/christmas";
import { requireStore } from "@/lib/auth";
import { getChristmasWindow } from "@/lib/christmas";
import { appNow } from "@/lib/clock";
import { db } from "@/lib/db";
import { getStoreMoney } from "@/lib/ledger";
import { PAYMENT_METHODS, previewReference } from "@/lib/ledger/credit";
import { usd } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Balance" };

const LINE: Record<string, string> = {
  TOPUP: "Top-up",
  BONUS: "Bonus credit",
  FOUNDING: "Founding credit",
  LEAD_CHARGE: "Lead",
  REFUND: "Refund",
  ADJUSTMENT: "Adjustment",
};
const TOPUP_STATUS: Record<string, [ChipTone, string]> = {
  REPORTED: ["amber", "Waiting for Loop"],
  CONFIRMED: ["green", "Confirmed"],
  NOT_RECEIVED: ["red", "Not received"],
};

/** Board F · Balance. */
export default async function BalancePage() {
  const { store: s } = await requireStore({ next: "/store/balance" });
  const store = await db.store.findUniqueOrThrow({ where: { id: s.id } });
  const now = await appNow();
  const w = await getChristmasWindow(db);
  const reference = await previewReference(db, store.name);
  const [money, settings, topups, ledger] = await Promise.all([
    getStoreMoney(db, store.id, now),
    getAllSettings(db),
    db.topupRequest.findMany({
      where: { storeId: store.id },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    db.ledgerEntry.findMany({
      where: { storeId: store.id, status: { not: "VOID" } },
      include: { lead: { include: { member: { include: { user: { select: { name: true } } } } } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);

  return (
    <>
      <PageTitle
        title="Balance"
        sub={`${usd(store.leadPriceCents)} per lead · bonus and founding credit are spent after cash`}
      />
      <ChristmasBanner w={w} now={now} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat
          dark
          label="Available"
          value={usd(money.available)}
          sub={`About ${Math.floor(money.available / store.leadPriceCents)} leads`}
        />
        <Stat
          label="Cash · bonus"
          value={`${usd(money.cash, { compact: true })} · ${usd(money.bonus, { compact: true })}`}
          sub="Bonus includes founding credit"
        />
        <Stat
          label="Pending charges"
          value={usd(money.pendingCharges)}
          sub="Final after 7 days unless flagged"
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <SectionTitle>Add credit</SectionTitle>
          <ActionForm action={topupAction} className="flex flex-col gap-4">
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Pack</legend>
              {settings.topupPacks.map((p, i) => (
                <label
                  key={p.payCents}
                  className="border-mint-edge has-checked:border-emerald has-checked:bg-mint flex cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3"
                >
                  <span className="flex items-center gap-3">
                    <input
                      type="radio"
                      name="pack"
                      value={p.payCents}
                      defaultChecked={i === 0}
                      className="accent-emerald"
                    />
                    Pay {usd(p.payCents, { compact: true })}
                  </span>
                  <span className="font-medium">
                    {usd(p.creditCents, { compact: true })} credit
                    {p.creditCents > p.payCents && (
                      <span className="bg-ink text-lime ml-2 rounded-md px-1.5 py-0.5 text-xs">
                        +{usd(p.creditCents - p.payCents, { compact: true })}
                      </span>
                    )}
                  </span>
                </label>
              ))}
              <FieldError name="pack" />
            </fieldset>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">How you&apos;re paying</legend>
              {(Object.keys(PAYMENT_METHODS) as (keyof typeof PAYMENT_METHODS)[]).map((m) => (
                <label
                  key={m}
                  className="border-mint-edge has-checked:border-emerald has-checked:bg-mint flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3"
                >
                  <input type="radio" name="method" value={m} className="accent-emerald mt-1" />
                  <span>
                    <span className="font-medium">{PAYMENT_METHODS[m]}</span>
                    <br />
                    <span className="text-muted text-sm">{settings.paymentDetails[m]}</span>
                  </span>
                </label>
              ))}
              <FieldError name="method" />
            </fieldset>
            <div className="bg-panel flex items-center justify-between gap-3 rounded-xl px-4 py-3">
              <span className="text-sm">Put this reference in the payment note</span>
              <span className="font-mono text-lg font-medium tracking-wider">{reference}</span>
            </div>
            <input type="hidden" name="reference" value={reference} />
            <p className="text-muted text-sm">
              Send the payment, then tap below. We add the credit once we see it, usually within a
              day.
            </p>
            <SubmitButton variant="lime" full>
              I&apos;ve sent the payment
            </SubmitButton>
          </ActionForm>
        </Card>

        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <SectionTitle>Budget and alerts</SectionTitle>
            {store.monthlyCapCents && (
              <div className="flex flex-col gap-2">
                <div className="flex justify-between text-sm">
                  <span>Spent this month</span>
                  <span className="text-muted">
                    {usd(money.monthSpend)} of {usd(store.monthlyCapCents)}
                  </span>
                </div>
                <Progress value={money.monthSpend} max={store.monthlyCapCents} />
              </div>
            )}
            <ActionForm action={storeSettingsAction} className="flex flex-col gap-4">
              <Field
                label="Monthly budget ($)"
                htmlFor="cap"
                optional
                hint="Your perks pause when it's reached, and go live again on the 1st."
              >
                <Input
                  id="cap"
                  name="cap"
                  inputMode="decimal"
                  defaultValue={store.monthlyCapCents ? String(store.monthlyCapCents / 100) : ""}
                  placeholder="No limit"
                />
                <FieldError name="cap" />
              </Field>
              <Checkbox
                name="alerts"
                defaultChecked={store.alertsOn}
                label="WhatsApp me for each new lead"
              />
              <SubmitButton variant="secondary">Save</SubmitButton>
            </ActionForm>
          </Card>

          <Card className="flex flex-col gap-3">
            <SectionTitle>Payments</SectionTitle>
            {topups.length === 0 ? (
              <Empty>No payments yet.</Empty>
            ) : (
              <ul className="divide-mint-line flex flex-col divide-y">
                {topups.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-mono font-medium">{t.reference}</p>
                      <p className="text-muted">
                        {usd(t.packPayCents, { compact: true })} by{" "}
                        {PAYMENT_METHODS[t.method as keyof typeof PAYMENT_METHODS] ?? t.method} ·{" "}
                        {formatDate(t.createdAt, now)}
                      </p>
                    </div>
                    <Chip tone={TOPUP_STATUS[t.status][0]}>{TOPUP_STATUS[t.status][1]}</Chip>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>History</SectionTitle>
        {ledger.length === 0 ? (
          <Empty>Nothing yet.</Empty>
        ) : (
          <Table head={["Date", "What", "Amount", ""]}>
            {ledger.map((e) => (
              <tr key={e.id}>
                <td className="text-muted">{formatDate(e.createdAt, now)}</td>
                <td>
                  {LINE[e.type]}
                  {e.lead ? ` · ${e.lead.member.user.name?.split(" ")[0] ?? "member"}` : ""}
                  {e.note ? <span className="text-muted"> · {e.note}</span> : null}
                </td>
                <td className={e.amountCents < 0 ? "font-medium" : "text-emerald font-medium"}>
                  {e.amountCents === 0 ? usd(0) : usd(e.amountCents, { sign: true })}
                </td>
                <td>{e.status === "PENDING" && <Chip tone="amber">Pending</Chip>}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
