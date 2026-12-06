import type { Metadata } from "next";
import type { ReactNode } from "react";
import { categoryAction, settingsAction } from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Card, Checkbox, Input, PageTitle, SectionTitle, Textarea } from "@/components/ui";
import { db } from "@/lib/db";
import { PAYMENT_METHODS } from "@/lib/ledger/credit";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Settings" };

const dollars = (c: number) => (c / 100).toFixed(2).replace(/\.00$/, "");
const pct = (bps: number) => (bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="border-mint-line grid items-center gap-2 border-b py-3 last:border-0 sm:grid-cols-[1fr_12rem]">
      <span>
        <span className="text-[15px]">{label}</span>
        {hint && <span className="text-muted block text-[13px]">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/** Settings (not drawn on the canvas): prices, packs, credit, partner terms. */
export default async function SettingsPage() {
  const [s, categories] = await Promise.all([
    getAllSettings(db),
    db.category.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { stores: true } } },
    }),
  ]);
  const packs = [0, 1, 2].map((i) => s.topupPacks[i]);

  return (
    <>
      <PageTitle
        title="Settings"
        sub="Every change is logged. Changes apply from now on; past charges and earnings stay as they were."
      />

      <Card className="flex flex-col gap-4">
        <SectionTitle>Categories and price per lead</SectionTitle>
        <p className="text-muted text-sm">
          Stores copy their category&apos;s price when they sign up. Tick the box to reprice
          existing stores too.
        </p>
        <div className="flex flex-col gap-2">
          {categories.map((c) => (
            <ActionForm
              key={c.id}
              action={categoryAction}
              className="grid items-center gap-2 sm:grid-cols-[1fr_8rem_auto_auto]"
            >
              <input type="hidden" name="id" value={c.id} />
              <Input name="name" defaultValue={c.name} aria-label="Category name" />
              <Input
                name="price"
                defaultValue={dollars(c.leadPriceCents)}
                inputMode="decimal"
                aria-label="Price per lead in dollars"
              />
              <Checkbox name="apply" label={`Reprice ${c._count.stores} stores`} />
              <SubmitButton size="sm" variant="secondary">
                Save
              </SubmitButton>
            </ActionForm>
          ))}
          <ActionForm
            action={categoryAction}
            resetOnSuccess
            className="border-mint-line grid items-center gap-2 border-t pt-3 sm:grid-cols-[1fr_8rem_auto]"
          >
            <Input name="name" placeholder="New category" aria-label="New category name" />
            <Input
              name="price"
              placeholder="Price ($)"
              inputMode="decimal"
              aria-label="Price per lead in dollars"
            />
            <SubmitButton size="sm">Add</SubmitButton>
            <FieldError name="name" />
            <FieldError name="price" />
          </ActionForm>
        </div>
      </Card>

      <ActionForm action={settingsAction} className="flex flex-col gap-6">
        <Card>
          <SectionTitle className="mb-2">Top-up packs</SectionTitle>
          {packs.map((p, i) => (
            <Row
              key={i}
              label={`Pack ${i + 1}`}
              hint="Store pays → gets credit ($). Leave both empty to remove."
            >
              <span className="flex items-center gap-2">
                <Input
                  name={`packPay${i}`}
                  defaultValue={p ? dollars(p.payCents) : ""}
                  inputMode="decimal"
                  aria-label={`Pack ${i + 1} price`}
                />
                →
                <Input
                  name={`packCredit${i}`}
                  defaultValue={p ? dollars(p.creditCents) : ""}
                  inputMode="decimal"
                  aria-label={`Pack ${i + 1} credit`}
                />
              </span>
            </Row>
          ))}
          <Row
            label="Christmas offer: first free day"
            hint="Every lead is free from this day (Beirut time)."
          >
            <Input name="christmasFirstDay" type="date" defaultValue={s.christmasWindow.firstDay} />
          </Row>
          <Row
            label="Christmas offer: last free day"
            hint="Included. To end the offer early, set both days in the past."
          >
            <Input name="christmasLastDay" type="date" defaultValue={s.christmasWindow.lastDay} />
          </Row>
          <Row
            label="Founding credit"
            hint="Free leads for each new store, at its own price. Starts after the Christmas offer; never for stores that got Christmas leads."
          >
            <Input
              name="foundingCreditLeads"
              defaultValue={s.foundingCreditLeads}
              inputMode="numeric"
            />
          </Row>
          <Row
            label="Credit expiry (months)"
            hint="Unspent credit expires this long after it was added."
          >
            <Input
              name="creditExpiryMonths"
              defaultValue={s.creditExpiryMonths}
              inputMode="numeric"
            />
          </Row>
          <Row label="Pending days" hint="Charges can be flagged for this long, then become final.">
            <Input name="pendingDays" defaultValue={s.pendingDays} inputMode="numeric" />
          </Row>
          <Row label="Live perks per store">
            <Input
              name="maxLivePerksPerStore"
              defaultValue={s.maxLivePerksPerStore}
              inputMode="numeric"
            />
          </Row>
        </Card>

        <Card>
          <SectionTitle className="mb-2">Partners</SectionTitle>
          <Row
            label="Creator share (%)"
            hint="Default for new creators; each partner's own rate is set at approval."
          >
            <Input name="partnerShare" defaultValue={pct(s.partnerShareBps)} inputMode="decimal" />
          </Row>
          <Row label="Creator months">
            <Input name="partnerMonths" defaultValue={s.partnerMonths} inputMode="numeric" />
          </Row>
          <Row
            label="Introducer share (%)"
            hint="Default for new introducers; agreed per introducer at approval."
          >
            <Input
              name="introducerShare"
              defaultValue={pct(s.introducerShareBps)}
              inputMode="decimal"
            />
          </Row>
          <Row label="Introducer months">
            <Input name="introducerMonths" defaultValue={s.introducerMonths} inputMode="numeric" />
          </Row>
          <Row label="Payout minimum ($)" hint="Smaller amounts roll over to the next month.">
            <Input
              name="payoutMinimum"
              defaultValue={dollars(s.payoutMinimumCents)}
              inputMode="decimal"
            />
          </Row>
          <Row
            label="Payout hold (days)"
            hint="After each month ends, before earnings can be paid."
          >
            <Input name="payoutHoldDays" defaultValue={s.payoutHoldDays} inputMode="numeric" />
          </Row>
        </Card>

        <Card>
          <SectionTitle className="mb-2">Payment details shown to stores</SectionTitle>
          {(Object.keys(PAYMENT_METHODS) as (keyof typeof PAYMENT_METHODS)[]).map((m) => (
            <div
              key={m}
              className="border-mint-line flex flex-col gap-1.5 border-b py-3 last:border-0"
            >
              <label htmlFor={`pay${m}`} className="text-[15px]">
                {PAYMENT_METHODS[m]}
              </label>
              <Textarea
                id={`pay${m}`}
                name={`pay${m}`}
                defaultValue={s.paymentDetails[m]}
                rows={2}
                maxLength={300}
              />
            </div>
          ))}
        </Card>
        <div>
          <SubmitButton>Save settings</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
