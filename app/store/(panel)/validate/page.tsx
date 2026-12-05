import type { Metadata } from "next";
import { validateAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Card, Empty, Field, Input, PageTitle, SectionTitle } from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { perkTitle } from "@/lib/perks/format";
import { shortName } from "@/lib/stores/leads";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Validate a code" };

/** Board 8 · Store: validate code. Owners and staff. */
export default async function ValidatePage() {
  const { store } = await requireStore({ ownerOnly: false, next: "/store/validate" });
  const recent = await db.claim.findMany({
    where: { storeId: store.id, status: "USED" },
    include: { perk: true, member: { include: { user: { select: { name: true } } } } },
    orderBy: { usedAt: "desc" },
    take: 10,
  });
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <PageTitle
        title="Validate a code"
        sub="Check the member's Loop code before you give the discount."
      />
      <Card>
        <ActionForm action={validateAction} resetOnSuccess className="flex flex-col gap-4">
          <Field
            label="Code"
            htmlFor="code"
            hint="Looks like LOOP-7K2M. Upper or lower case both work."
          >
            <Input
              id="code"
              name="code"
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="LOOP-"
              className="h-14 text-center font-mono text-2xl tracking-[0.2em] uppercase"
              maxLength={12}
            />
            <FieldError name="code" />
          </Field>
          <Field
            label="Order total before discount ($)"
            htmlFor="total"
            optional
            hint="Helps you see the sales Loop brings."
          >
            <Input id="total" name="total" inputMode="decimal" placeholder="45.00" />
            <FieldError name="total" />
          </Field>
          <SubmitButton full size="lg" pendingText="Checking…">
            Validate
          </SubmitButton>
        </ActionForm>
      </Card>
      <section className="flex flex-col gap-3">
        <SectionTitle>Recently used</SectionTitle>
        {recent.length === 0 ? (
          <Empty>Codes you validate show here.</Empty>
        ) : (
          <ul className="divide-mint-line border-mint-line flex flex-col divide-y rounded-2xl border bg-white">
            {recent.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div>
                  <p className="font-mono font-medium">{c.code}</p>
                  <p className="text-muted">
                    {shortName(c.member.user.name)} · {perkTitle(c.perk)}
                  </p>
                </div>
                <div className="text-muted text-right">
                  {c.orderTotalCents ? (
                    <p className="text-ink font-medium">{usd(c.orderTotalCents)}</p>
                  ) : null}
                  <p>{c.usedAt ? formatDateTime(c.usedAt) : ""}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
