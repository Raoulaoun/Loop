import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { categoryAction, settingsAction, viewerAction } from "@/app/actions/admin";
import { PhoneInput } from "@/components/auth";
import { listViewers } from "@/lib/admin/viewers";
import { formatPhone } from "@/lib/phone";
import { formatDate } from "@/lib/time";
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
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const [s, categories, viewers] = await Promise.all([
    getAllSettings(db),
    db.category.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { stores: true } } },
    }),
    listViewers(),
  ]);
  const packs = [0, 1, 2].map((i) => s.topupPacks[i]);

  return (
    <>
      <PageTitle
        title="Settings"
        sub="Every change is logged. Changes apply from now on; past charges and earnings stay as they were."
      />

      <Card className="flex flex-col gap-4">
        <SectionTitle>Viewers (read-only admin)</SectionTitle>
        <p className="text-muted text-sm">
          Viewers see the overview and store pages only: no forms, no member data, no exports. A
          person signs in at /signin with a WhatsApp code. A bot viewer has a username and password
          and signs in at /signin/viewer; its password is shown once, when made or reset.
        </p>
        {viewers.length > 0 && (
          <ul className="divide-mint-line flex flex-col divide-y text-sm">
            {viewers.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3 py-2.5">
                <span>
                  {v.name ?? "Viewer"} · {v.login ? `username ${v.login}` : formatPhone(v.phone)}{" "}
                  <span className="text-muted">
                    · {v.verifiedAt ? "signed in" : "hasn't signed in yet"} · added{" "}
                    {formatDate(v.createdAt)}
                  </span>
                </span>
                <span className="flex flex-wrap justify-end gap-2">
                  {v.login && (
                    <ActionForm action={viewerAction}>
                      <input type="hidden" name="op" value="reset" />
                      <input type="hidden" name="userId" value={v.id} />
                      <SubmitButton variant="secondary" size="sm">
                        New password
                      </SubmitButton>
                    </ActionForm>
                  )}
                  <ActionForm action={viewerAction}>
                    <input type="hidden" name="op" value="remove" />
                    <input type="hidden" name="userId" value={v.id} />
                    <SubmitButton variant="secondary" size="sm">
                      Remove
                    </SubmitButton>
                  </ActionForm>
                </span>
              </li>
            ))}
          </ul>
        )}
        <ActionForm
          action={viewerAction}
          resetOnSuccess
          className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
        >
          <input type="hidden" name="op" value="add" />
          <PhoneInput />
          <label className="flex flex-col gap-1.5 text-[15px]">
            Name (optional)
            <Input name="name" maxLength={80} placeholder="Stats bot" />
          </label>
          <SubmitButton variant="secondary">Add viewer</SubmitButton>
        </ActionForm>
        <ActionForm
          action={viewerAction}
          className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
        >
          <input type="hidden" name="op" value="bot" />
          <label className="flex flex-col gap-1.5 text-[15px]">
            Bot username
            <Input name="login" maxLength={40} placeholder="stats-bot" autoCapitalize="none" />
            <FieldError name="login" />
          </label>
          <label className="flex flex-col gap-1.5 text-[15px]">
            Name (optional)
            <Input name="name" maxLength={80} placeholder="Stats bot" />
          </label>
          <SubmitButton variant="secondary">Add bot viewer</SubmitButton>
        </ActionForm>
      </Card>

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

        <Card className="flex flex-col gap-2">
          <SectionTitle>Store qualifications for agents</SectionTitle>
          <p className="text-muted text-sm">
            What agents check a store against before they mark it qualified (one per line). A
            qualified store still waits for you to publish it.
          </p>
          <Textarea
            name="storeQualifications"
            aria-label="Store qualifications, one per line"
            defaultValue={s.storeQualifications.join("\n")}
            rows={8}
            maxLength={6000}
          />
          <FieldError name="storeQualifications" />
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
