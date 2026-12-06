import type { Metadata } from "next";
import { validateAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { perkTitle } from "@/lib/perks/format";
import { shortName } from "@/lib/stores/leads";
import { formatDate } from "@/lib/time";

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
  const now = new Date();
  const when = (d: Date | null) => {
    if (!d) return "";
    const days = Math.floor((startOfDay(now) - startOfDay(d)) / 86_400_000);
    return days === 0 ? "today" : days === 1 ? "yesterday" : formatDate(d, now);
  };
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <h1 className="text-[28px] leading-tight font-medium">Validate a code</h1>
      <div className="sm:border-mint-line -mt-2 sm:rounded-2xl sm:border sm:bg-white sm:p-6">
        <ActionForm action={validateAction} resetOnSuccess className="flex flex-col gap-4">
          <Field label="Member's code" htmlFor="code">
            <Input
              id="code"
              name="code"
              autoFocus
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="LOOP-7K2M"
              className="h-14 text-[20px] tracking-[0.08em] uppercase placeholder:tracking-[0.08em]"
              maxLength={12}
            />
            <FieldError name="code" />
          </Field>
          <Field label="Order total (before discount)" htmlFor="total">
            <div className="relative">
              <span className="text-muted pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-[18px]">
                $
              </span>
              <Input
                id="total"
                name="total"
                inputMode="decimal"
                placeholder="0.00"
                className="h-14 pl-9 text-[18px]"
              />
            </div>
            <FieldError name="total" />
          </Field>
          <SubmitButton full size="lg" pendingText="Checking…">
            Validate
          </SubmitButton>
        </ActionForm>
      </div>
      <section className="flex flex-col">
        <h2 className="text-lg font-medium">Recent</h2>
        {recent.length === 0 ? (
          <p className="text-muted mt-2 text-[15px]">Codes you validate show here.</p>
        ) : (
          <ul className="divide-mint-line mt-2 flex flex-col divide-y">
            {recent.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <p className="text-[16px] tracking-[0.04em]">{c.code}</p>
                  <p className="text-muted truncate text-[13px]">
                    {shortName(c.member.user.name)} • {perkTitle(c.perk)}
                  </p>
                </div>
                <p className="text-muted shrink-0 text-[15px]">
                  {c.orderTotalCents ? `${usd(c.orderTotalCents, { compact: true })} • ` : ""}
                  {when(c.usedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const startOfDay = (d: Date) => {
  const [y, m, day] = d
    .toLocaleDateString("en-CA", { timeZone: "Asia/Beirut" })
    .split("-")
    .map(Number);
  return Date.UTC(y, m - 1, day);
};
