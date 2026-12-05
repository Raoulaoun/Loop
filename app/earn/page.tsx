import type { Metadata } from "next";
import { partnerApplyAction } from "@/app/actions/auth";
import { PhoneInput } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Faq, Hero, Section } from "@/components/marketing";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { ButtonLink, Field, Input, Notice, Pills, Textarea } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { formatPhone } from "@/lib/phone";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Earn with Loop" };

const pct = (bps: number) =>
  `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

export default async function EarnPage() {
  const [user, s] = await Promise.all([getCurrentUser(), getAllSettings(db)]);
  return (
    <>
      <SiteHeader variant="earn" />
      <main className="flex-1">
        <Hero
          dark
          eyebrow="Partners"
          title="Bring people to Loop. Earn every month."
          sub="Creators share their code with followers. Agencies and consultants introduce stores. You earn a share of the revenue they bring."
        >
          <ButtonLink href="#apply" variant="lime" size="lg">
            Apply now
          </ButtonLink>
        </Hero>

        <Section title="Two ways to earn">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="border-mint-line rounded-2xl border bg-white p-6">
              <h3 className="text-lg font-medium">Creators</h3>
              <p className="text-emerald mt-2 text-4xl font-medium">{pct(s.partnerShareBps)}</p>
              <p className="text-muted mt-2 text-[15px]">
                of what stores pay for leads from members who join with your code, for{" "}
                {s.partnerMonths} months from each member joining.
              </p>
            </div>
            <div className="border-mint-line rounded-2xl border bg-white p-6">
              <h3 className="text-lg font-medium">Store introducers</h3>
              <p className="text-emerald mt-2 text-4xl font-medium">
                from {pct(s.introducerShareBps)}
              </p>
              <p className="text-muted mt-2 text-[15px]">
                of the top-ups paid by stores you introduce, for {s.introducerMonths} months from
                the store going live. Your rate is agreed when we approve you.
              </p>
            </div>
          </div>
        </Section>

        <Section tint title="Questions">
          <Faq
            items={[
              {
                q: "When do I get paid?",
                a: `Earnings are worked out at the start of each month, held for ${s.payoutHoldDays} days for refunds, then paid once you have at least ${usd(s.payoutMinimumCents, { compact: true })}. Smaller amounts roll over.`,
              },
              {
                q: "What counts for creators?",
                a: "Members who sign up with your link or code and claim at least one perk. Only cash spent by stores counts, minus refunds.",
              },
              {
                q: "Where do I see my numbers?",
                a: "Your partner dashboard shows sign-ups, active members and earnings. You see totals only, never members' details.",
              },
            ]}
          />
        </Section>

        <Section id="apply" title="Apply">
          <div className="border-mint-line max-w-xl rounded-3xl border bg-white p-6">
            {user?.partner ? (
              <Notice tone="ok">You&apos;ve already applied. We&apos;ll reply on WhatsApp.</Notice>
            ) : (
              <ActionForm action={partnerApplyAction} className="flex flex-col gap-4">
                <Field label="How would you work with Loop?">
                  <Pills
                    name="type"
                    options={[
                      { value: "CREATOR", label: "Creator: I bring members" },
                      { value: "STORE_INTRODUCER", label: "Introducer: I bring stores" },
                    ]}
                  />
                  <FieldError name="type" />
                </Field>
                <Field label="Your name" htmlFor="name">
                  <Input id="name" name="name" defaultValue={user?.name ?? ""} maxLength={80} />
                  <FieldError name="name" />
                </Field>
                <Field
                  label="Name people know you by"
                  htmlFor="displayName"
                  hint="Your page, brand or agency."
                >
                  <Input
                    id="displayName"
                    name="displayName"
                    maxLength={80}
                    placeholder="e.g. Beirut Deals"
                  />
                  <FieldError name="displayName" />
                </Field>
                <Field label="Link" htmlFor="link" optional>
                  <Input
                    id="link"
                    name="link"
                    maxLength={200}
                    placeholder="instagram.com/yourpage"
                  />
                </Field>
                <Field
                  label="Your audience or the stores you work with"
                  htmlFor="audience"
                  optional
                >
                  <Textarea id="audience" name="audience" maxLength={500} rows={3} />
                </Field>
                {user ? (
                  <p className="text-muted text-sm">Applying as {formatPhone(user.phone)}</p>
                ) : (
                  <PhoneInput />
                )}
                <SubmitButton full pendingText="Sending…">
                  {user ? "Send application" : "Send me a code"}
                </SubmitButton>
              </ActionForm>
            )}
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
