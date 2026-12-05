import type { Metadata } from "next";
import { Faq, Hero, Section } from "@/components/marketing";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { buttonClass, ButtonLink, Field, Input, Select } from "@/components/ui";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Loop for stores" };

export default async function ForStoresPage() {
  const [categories, settings] = await Promise.all([
    db.category.findMany({ orderBy: { leadPriceCents: "asc" } }),
    getAllSettings(db),
  ]);
  const steps = [
    {
      t: "Create your store",
      b: "Your name, WhatsApp number and how customers buy from you. Five minutes.",
    },
    {
      t: "Add a perk and your page",
      b: "A discount or a free item, your logo and photos. We review everything within a day.",
    },
    {
      t: "Members claim, you get leads",
      b: "Each member who lets you contact them is a lead: name and WhatsApp number. You pay once per member.",
    },
  ];
  return (
    <>
      <SiteHeader variant="stores" />
      <main className="flex-1">
        <Hero
          eyebrow="For stores"
          title={<>New customers who asked to hear from you.</>}
          sub="List a perk on Loop for free. Pay only for opted-in leads, from a prepaid balance you control. No subscription, no contract."
        >
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/store/signup" variant="lime" size="lg">
              Become a partner store
            </ButtonLink>
            <ButtonLink
              href="#pricing"
              size="lg"
              className="border border-white/30 bg-transparent hover:bg-white/10"
            >
              See prices
            </ButtonLink>
          </div>
        </Hero>

        <Section title="How it works">
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.t} className="border-mint-line rounded-2xl border bg-white p-6">
                <span className="bg-mint text-emerald flex size-10 items-center justify-center rounded-full text-lg font-medium">
                  {i + 1}
                </span>
                <h3 className="mt-4 text-lg font-medium">{s.t}</h3>
                <p className="text-muted mt-1.5 text-[15px]">{s.b}</p>
              </li>
            ))}
          </ol>
        </Section>

        <Section
          id="pricing"
          tint
          title="Prices"
          sub="You pay per lead: a member who claims your perk and ticks “Let the store contact me”. Claims without opt-in are free. A member is a lead for your store once, ever."
        >
          <div className="grid gap-6 md:grid-cols-2">
            <div className="border-mint-line rounded-2xl border bg-white p-6">
              <h3 className="font-medium">Price per lead</h3>
              <ul className="divide-mint-line mt-4 flex flex-col divide-y">
                {categories.map((c) => (
                  <li key={c.id} className="flex justify-between py-3 text-[15px]">
                    <span>{c.name}</span>
                    <span className="font-medium">{usd(c.leadPriceCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-mint-line rounded-2xl border bg-white p-6">
              <h3 className="font-medium">Top-up packs</h3>
              <ul className="mt-4 flex flex-col gap-3">
                {settings.topupPacks.map((p) => (
                  <li
                    key={p.payCents}
                    className="bg-panel flex items-center justify-between rounded-xl px-4 py-3"
                  >
                    <span className="text-[15px]">Pay {usd(p.payCents, { compact: true })}</span>
                    <span className="font-medium">
                      {usd(p.creditCents, { compact: true })} credit
                      {p.creditCents > p.payCents && (
                        <span className="bg-ink text-lime ml-2 rounded-full px-2 py-0.5 text-xs">
                          +{usd(p.creditCents - p.payCents, { compact: true })}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-muted mt-4 text-sm">
                Founding stores start with {settings.foundingCreditLeads} free leads. Pay by Whish,
                OMT, bank transfer or cash. Set a monthly budget and your perks pause when it&apos;s
                reached.
              </p>
            </div>
          </div>
        </Section>

        <Section title="Questions">
          <Faq
            items={[
              {
                q: "What does a lead get me?",
                a: "The member's name and WhatsApp number, with their permission to contact you about your offers. You see only members who opted in for your store.",
              },
              {
                q: "What if a number is wrong?",
                a: "Flag the lead within 7 days. If the number doesn't work on WhatsApp, the credit comes back automatically; otherwise Loop reviews it.",
              },
              {
                q: "Can I stop at any time?",
                a: "Yes. Pause your perks, or simply don't top up. Unused credit stays on your balance for 12 months.",
              },
              {
                q: "Can I message members in bulk?",
                a: "Contact members one to one, about your own offers, and stop if they ask. Loop never sends bulk messages for you.",
              },
            ]}
          />
        </Section>

        <section className="bg-emerald text-white">
          <div className="mx-auto max-w-3xl px-5 py-16">
            <h2 className="text-3xl font-medium">Start in five minutes</h2>
            <form
              action="/store/signup"
              method="get"
              className="text-ink mt-8 grid gap-4 rounded-3xl bg-white p-6 sm:grid-cols-2"
            >
              <Field label="Store name" htmlFor="fs-store">
                <Input id="fs-store" name="storeName" required maxLength={60} />
              </Field>
              <Field label="Your name" htmlFor="fs-owner">
                <Input id="fs-owner" name="ownerName" required maxLength={80} />
              </Field>
              <Field label="Category" htmlFor="fs-cat">
                <Select id="fs-cat" name="categoryId" defaultValue="">
                  <option value="" disabled>
                    Pick one
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <button className={`${buttonClass("primary", "md", true)} self-end`}>Continue</button>
            </form>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
