import type { Metadata } from "next";
import Link from "next/link";
import { perkAction, perkStateAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  ButtonLink,
  Card,
  Chip,
  type ChipTone,
  Empty,
  Field,
  Input,
  Notice,
  PageTitle,
  Pills,
  Select,
  Textarea,
} from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Perk } from "@/lib/generated/prisma/client";
import { perkTitle, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { getSetting } from "@/lib/settings";
import { isPostLaunch } from "@/lib/stores/content";
import { beirutMonthRange, formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Perks" };

const STATUS: Record<string, [ChipTone, string]> = {
  DRAFT: ["grey", "Draft"],
  IN_REVIEW: ["amber", "In review"],
  LIVE: ["green", "Live"],
  PAUSED: ["grey", "Paused"],
  ENDED: ["red", "Ended"],
};

const one = (v: string | string[] | undefined) => [v].flat()[0];

/** Board E · Perks. */
export default async function PerksPage({ searchParams }: PageProps<"/store/perks">) {
  const sp = await searchParams;
  const { store: s } = await requireStore({ next: "/store/perks" });
  const store = await db.store.findUniqueOrThrow({ where: { id: s.id } });
  const { start } = beirutMonthRange();
  const [perks, max, monthClaims] = await Promise.all([
    db.perk.findMany({
      where: { storeId: store.id },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    }),
    getSetting(db, "maxLivePerksPerStore"),
    db.claim.groupBy({
      by: ["perkId"],
      where: { storeId: store.id, createdAt: { gte: start } },
      _count: true,
    }),
  ]);
  const claimsBy = new Map(monthClaims.map((c) => [c.perkId, c._count]));
  const editing = one(sp.edit) ? perks.find((p) => p.id === one(sp.edit)) : undefined;
  const creating = one(sp.new) === "1";
  const active = perks.filter((p) => ["DRAFT", "IN_REVIEW", "LIVE"].includes(p.status)).length;
  const post = isPostLaunch(store);

  if (editing || creating)
    return (
      <>
        <PageTitle
          title={editing ? "Edit perk" : "New perk"}
          sub={
            post
              ? "We review new perks and changes before they show."
              : "Your perk is reviewed with your store."
          }
        />
        {editing?.status === "LIVE" && (
          <Notice>Your perk stays live as it is until we approve the change.</Notice>
        )}
        <PerkForm perk={editing} />
      </>
    );

  return (
    <>
      <PageTitle
        title="Perks"
        sub={`Up to ${max} perks can be live or waiting at once.`}
        action={
          active < max ? (
            <ButtonLink href="/store/perks?new=1">New perk</ButtonLink>
          ) : (
            <span className="text-muted text-sm">Pause or end a perk to add another</span>
          )
        }
      />
      {one(sp.saved) && <Notice tone="ok">{one(sp.saved)}</Notice>}
      {perks.length === 0 ? (
        <Empty>
          No perks yet. <Link href="/store/perks?new=1">Create your first perk</Link>
        </Empty>
      ) : (
        <div className="flex flex-col gap-3">
          {perks.map((p) => {
            const [tone, label] = STATUS[p.status];
            return (
              <Card
                key={p.id}
                className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-lg font-medium">{perkTitle(p)}</p>
                    <Chip tone={tone}>{label}</Chip>
                    {p.pendingJson && <Chip tone="amber">Edit in review</Chip>}
                  </div>
                  <p className="text-muted text-sm">
                    {VALID_WHERE_TEXT[p.validWhere]} · codes valid {p.codeValidDays} days
                    {p.endsAt ? ` · ends ${formatDate(p.endsAt)}` : ""}
                    {p.monthlyClaimCap
                      ? ` · ${claimsBy.get(p.id) ?? 0} of ${p.monthlyClaimCap} claims this month`
                      : ` · ${claimsBy.get(p.id) ?? 0} claims this month`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {p.status !== "ENDED" && (
                    <ButtonLink href={`/store/perks?edit=${p.id}`} variant="secondary" size="sm">
                      Edit
                    </ButtonLink>
                  )}
                  <StateButton perk={p} action="pause" when={p.status === "LIVE"} label="Pause" />
                  <StateButton
                    perk={p}
                    action="resume"
                    when={p.status === "PAUSED"}
                    label="Go live"
                  />
                  <StateButton
                    perk={p}
                    action="submit"
                    when={p.status === "DRAFT" && post}
                    label="Send for review"
                  />
                  <StateButton
                    perk={p}
                    action="delete"
                    when={p.status === "DRAFT"}
                    label="Delete"
                    danger
                  />
                  <StateButton
                    perk={p}
                    action="end"
                    when={p.status === "LIVE" || p.status === "PAUSED"}
                    label="End"
                    danger
                  />
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </>
  );
}

function StateButton({
  perk,
  action,
  when,
  label,
  danger,
}: {
  perk: Perk;
  action: string;
  when: boolean;
  label: string;
  danger?: boolean;
}) {
  if (!when) return null;
  return (
    <ActionForm action={perkStateAction} className="flex flex-col">
      <input type="hidden" name="perkId" value={perk.id} />
      <input type="hidden" name="action" value={action} />
      <SubmitButton variant={danger ? "danger" : "secondary"} size="sm" pendingText="…">
        {label}
      </SubmitButton>
    </ActionForm>
  );
}

function PerkForm({ perk }: { perk?: Perk }) {
  const pending = (perk?.pendingJson ?? null) as Partial<Record<keyof Perk, unknown>> | null;
  const v = <K extends keyof Perk>(k: K) =>
    (pending && k in pending ? pending[k] : perk?.[k]) as Perk[K] | string | undefined;
  const ends = v("endsAt");
  const endsValue = ends ? new Date(ends as string | Date).toISOString().slice(0, 10) : "";
  const min = v("minSpendCents") as number | null | undefined;
  return (
    <Card>
      <ActionForm action={perkAction} className="grid gap-5 md:grid-cols-2">
        {perk && <input type="hidden" name="perkId" value={perk.id} />}
        <div className="md:col-span-2">
          <Field label="Type">
            <Pills
              name="type"
              defaultValue={(v("type") as string) ?? "PERCENT_OFF"}
              options={[
                { value: "PERCENT_OFF", label: "% off" },
                { value: "AMOUNT_OFF", label: "$ off" },
                { value: "FREE_ITEM", label: "Free item" },
              ]}
            />
            <FieldError name="type" />
          </Field>
        </div>
        <Field
          label="Value"
          htmlFor="value"
          hint="15 for 15% or $15 off; the item's name for a free item."
        >
          <Input
            id="value"
            name="value"
            defaultValue={(v("value") as string) ?? ""}
            maxLength={60}
            required
          />
          <FieldError name="value" />
        </Field>
        <Field
          label="Title members see"
          htmlFor="title"
          optional
          hint="e.g. 15% off your first order. Left empty, we write one."
        >
          <Input
            id="title"
            name="title"
            defaultValue={(v("title") as string) ?? ""}
            maxLength={60}
          />
        </Field>
        <Field label="Minimum spend ($)" htmlFor="minSpend" optional>
          <Input
            id="minSpend"
            name="minSpend"
            inputMode="decimal"
            defaultValue={min ? String(min / 100) : ""}
          />
          <FieldError name="minSpend" />
        </Field>
        <Field label="Where the code works">
          <Pills
            name="validWhere"
            defaultValue={(v("validWhere") as string) ?? "BOTH"}
            options={Object.entries(VALID_WHERE_TEXT).map(([value, label]) => ({ value, label }))}
          />
          <FieldError name="validWhere" />
        </Field>
        <Field label="Codes are valid for" htmlFor="codeValidDays">
          <Select
            id="codeValidDays"
            name="codeValidDays"
            defaultValue={String(v("codeValidDays") ?? 30)}
          >
            {[7, 14, 30, 60, 90].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Perk ends on" htmlFor="endsAt" optional>
          <Input id="endsAt" name="endsAt" type="date" defaultValue={endsValue} />
        </Field>
        <Field
          label="Claims per month"
          htmlFor="monthlyClaimCap"
          optional
          hint="The perk hides once reached, until the 1st."
        >
          <Input
            id="monthlyClaimCap"
            name="monthlyClaimCap"
            inputMode="numeric"
            defaultValue={String(v("monthlyClaimCap") ?? "")}
          />
          <FieldError name="monthlyClaimCap" />
        </Field>
        <div className="md:col-span-2">
          <Field
            label="Conditions"
            htmlFor="terms"
            optional
            hint="e.g. Not with other offers. One per order."
          >
            <Textarea
              id="terms"
              name="terms"
              defaultValue={(v("terms") as string) ?? ""}
              maxLength={300}
              rows={2}
            />
          </Field>
        </div>
        <div className="flex gap-3 md:col-span-2">
          <SubmitButton>
            {perk?.status === "LIVE" || perk?.status === "PAUSED" ? "Send for review" : "Save perk"}
          </SubmitButton>
          <ButtonLink href="/store/perks" variant="ghost">
            Cancel
          </ButtonLink>
        </div>
      </ActionForm>
    </Card>
  );
}
