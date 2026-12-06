import type { Metadata } from "next";
import Link from "next/link";
import { Eyebrow, FeatureIcon, H1, H2, Photo, WRAP } from "@/components/marketing";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { buttonClass, ButtonLink, cx, inputClass } from "@/components/ui";
import { getChristmasWindow, phaseOf } from "@/lib/christmas";
import { appNow } from "@/lib/clock";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { listVisiblePerks } from "@/lib/perks/queries";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Loop for stores" };

// "For stores page (new)" in the Claude Design file.

const GET = [
  {
    icon: "page",
    t: "A free store page",
    b: "Your photos, story, links and perks on a page you can share anywhere and people can find on Google.",
  },
  {
    icon: "people",
    t: "Leads who said yes",
    b: "Verified name and WhatsApp number of members who chose your store and agreed to hear from you.",
  },
  {
    icon: "tag",
    t: "Customers through the door",
    b: "Every member gets a one-time code for your perk, so you see exactly who bought because of Loop.",
  },
  {
    icon: "chart",
    t: "A clear monthly report",
    b: "Leads, codes used and sales from Loop members, so you always know what you paid for.",
  },
] as const;

const SELL = [
  {
    t: "Online store",
    b: "Members enter their code at checkout. Shopify connection coming.",
  },
  {
    t: "Instagram or WhatsApp",
    b: "Members send the code with their order. You validate it in the portal.",
  },
  {
    t: "Physical shop",
    b: "Members show their Loop code at the till. You type it in the portal.",
  },
];

const RULES = [
  "One member per verified phone number, so no fake sign-ups.",
  "You're charged once per member, however often they come back.",
  "Up to 2 messages a month to your leads keeps them happy to hear from you.",
  "Wrong number or not a real person? Flag it and we refund the lead.",
];

export default async function ForStoresPage() {
  const [categories, settings, perks, w] = await Promise.all([
    db.category.findMany({ orderBy: { name: "asc" } }),
    getAllSettings(db),
    listVisiblePerks({ take: 1 }),
    getChristmasWindow(db),
  ]);
  // Christmas launch offer: while it runs, lead with "free" and keep prices for after it.
  const xmas = phaseOf(w, await appNow()) === "during";
  const prices = categories.map((c) => c.leadPriceCents);
  const lowest = prices.length ? Math.min(...prices) : null;
  const highest = prices.length ? Math.max(...prices) : null;
  const leadPrice =
    lowest === null
      ? "Per category"
      : lowest === highest
        ? usd(lowest)
        : `${usd(lowest)} to ${usd(highest!)}`;
  const firstTopup = Math.min(...settings.topupPacks.map((p) => p.payCents));
  const sample = perks[0]?.store.slug;

  const steps = [
    { t: "Set up your page", b: "Add your photos, links and a perk. We check it and put it live." },
    xmas
      ? {
          t: "Get free leads until " + w.lastLabel,
          b: `No top-up needed for now. After ${w.lastLabel}, leads come from a prepaid balance, from ${usd(firstTopup, { compact: true })}. No surprise bills.`,
        }
      : {
          t: "Top up your balance",
          b: `Prepaid, from ${usd(firstTopup, { compact: true })}. Each lead is taken from it. When it runs out, your perk pauses. No surprise bills.`,
        },
    {
      t: "Members claim and opt in",
      b: "They find you through Loop's content, partner creators and other stores, claim your perk and choose to hear from you.",
    },
    {
      t: "Validate codes, see results",
      b: "Type the code in your partner portal in seconds and watch your report fill up.",
    },
  ];

  return (
    <>
      <SiteHeader variant="stores" />
      <main className="flex-1">
        {/* Hero */}
        <section className="bg-ink text-white">
          <div className={cx(WRAP, "grid items-center gap-12 py-14 md:py-[56px] lg:grid-cols-2")}>
            <div className="flex flex-col items-start">
              <Eyebrow dark>
                <span className="text-lime">Loop for stores</span>
              </Eyebrow>
              <H1 className="mt-7">New customers who asked to hear from you.</H1>
              <p className="mt-8 max-w-[540px] text-lg leading-relaxed md:text-[19px]">
                List your store on Loop for free. Members claim your perk, choose to hear from you,
                and you pay only for those leads. No commission on your sales.
              </p>
              {xmas && (
                <p className="bg-ink-2 text-lime mt-6 rounded-xl px-4 py-2.5 text-[16px] font-medium">
                  Christmas launch: every lead is free until {w.lastLabel}.
                </p>
              )}
              <div className="mt-8 flex flex-wrap gap-3">
                <ButtonLink href="#apply" variant="lime" size="lg" className="text-[17px]">
                  Become a partner
                </ButtonLink>
                {sample && (
                  <ButtonLink
                    href={`/s/${sample}`}
                    size="lg"
                    className="border border-white/40 bg-transparent text-[17px] text-white hover:bg-white/10 hover:text-white"
                  >
                    See a sample store page
                  </ButtonLink>
                )}
              </div>
            </div>
            <div className="relative">
              <Photo
                src="/images/store-owner.jpg"
                position="65% center"
                className="h-[380px] rounded-[28px] md:h-[480px]"
              />
              <div className="text-ink absolute bottom-7 -left-2.5 w-[236px] rounded-2xl bg-white px-[18px] py-4 shadow-xl">
                <p className="text-muted text-[13px]">This month</p>
                <p className="mt-1 leading-relaxed">
                  <strong className="font-medium">24</strong> new leads
                  <br />
                  <strong className="font-medium">61</strong> codes used
                  <br />
                  <strong className="font-medium">$1,830</strong> in sales
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* What you get */}
        <section className={cx(WRAP, "py-20")}>
          <H2>What you get</H2>
          <div className="mt-9 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {GET.map((g) => (
              <div key={g.t} className="border-mint-line bg-panel rounded-[22px] border p-7">
                <FeatureIcon name={g.icon} />
                <h3 className="mt-5 text-lg font-medium">{g.t}</h3>
                <p className="text-muted mt-3 text-[15px] leading-relaxed">{g.b}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="bg-mint scroll-mt-20">
          <div className={cx(WRAP, "grid items-center gap-12 py-20 lg:grid-cols-[1fr_440px]")}>
            <div>
              <H2>How it works</H2>
              <ol className="mt-8 flex flex-col gap-6">
                {steps.map((s, i) => (
                  <li key={s.t} className="flex gap-4">
                    <span className="bg-emerald flex size-10 shrink-0 items-center justify-center rounded-full font-medium text-white">
                      {i + 1}
                    </span>
                    <div>
                      <h3 className="text-lg font-medium">{s.t}</h3>
                      <p className="text-muted mt-1 text-[15px] leading-relaxed">{s.b}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="border-ink mx-auto w-full max-w-[336px] overflow-hidden rounded-[30px] border-8 bg-white">
              <div className="bg-ink flex items-center justify-between px-5 pt-2 pb-3">
                <span className="text-mint-soft text-[13px]">Partner portal</span>
                <span className="bg-lime text-ink rounded px-1.5 text-xs">Your store</span>
              </div>
              <div className="flex flex-col gap-3 p-5">
                <p className="text-lg font-medium">Validate a code</p>
                <div className={cx(inputClass, "flex items-center tracking-[0.06em]")}>
                  LOOP-7K2M
                </div>
                <span className={buttonClass("primary", "md", true)}>Validate</span>
                <p className="bg-mint text-emerald-deep rounded-xl px-3 py-2.5 text-sm">
                  Valid. Give 15% off.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Works however you sell */}
        <section className={cx(WRAP, "pt-20")}>
          <H2>Works however you sell</H2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {SELL.map((s) => (
              <div key={s.t} className="border-mint-line rounded-[20px] border bg-white p-6">
                <h3 className="text-lg font-medium">{s.t}</h3>
                <p className="text-muted mt-2 text-[15px] leading-relaxed">{s.b}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing + rules */}
        <section id="pricing" className={cx(WRAP, "grid scroll-mt-20 gap-5 py-20 md:grid-cols-2")}>
          <div className="bg-emerald rounded-[28px] p-9 text-white">
            {xmas && (
              <div className="mb-8" data-christmas-offer>
                <p className="bg-lime text-ink inline-block rounded-md px-2.5 py-0.5 text-sm font-medium">
                  Christmas launch
                </p>
                <h2 className="mt-3 text-[30px] leading-tight font-medium md:text-[34px]">
                  Join now: every lead is free until {w.lastLabel}.
                </h2>
                <p className="text-mint mt-3 text-[16px] leading-relaxed">
                  No top-up and no credit used until then. Your free store page stays free.
                </p>
              </div>
            )}
            <h2
              className={
                xmas
                  ? "border-t border-white/15 pt-6 text-xl font-medium"
                  : "text-[30px] font-medium md:text-[34px]"
              }
            >
              {xmas ? `After ${w.lastLabel}` : "Simple pricing"}
            </h2>
            <dl className="mt-4 divide-y divide-white/15 text-[17px]">
              {[
                [
                  "Store page and listing",
                  <span key="f" className="text-lime">
                    Free
                  </span>,
                ],
                ["Each opted-in lead", leadPrice],
                ["Commission on your sales", "None"],
                ["First top-up", `From ${usd(firstTopup, { compact: true })}`],
              ].map(([k, v], i) => (
                <div key={i} className="flex items-center justify-between gap-4 py-4">
                  <dt>{k}</dt>
                  <dd className="text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {categories.length > 1 && (
              <p className="text-mint mt-2 text-sm">
                Lead price by category:{" "}
                {categories.map((c) => `${c.name} ${usd(c.leadPriceCents)}`).join(" • ")}
              </p>
            )}
            {!xmas && (
              <p className="mt-3 text-sm">
                Founding partners: first {settings.foundingCreditLeads} leads free.
              </p>
            )}
          </div>
          <div className="border-mint-line bg-panel rounded-[28px] border p-9">
            <h2 className="text-[30px] font-medium md:text-[34px]">Rules that protect you</h2>
            <ul className="text-muted mt-5 flex flex-col gap-4 text-[17px] leading-relaxed">
              {RULES.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </div>
        </section>

        {/* Become a partner */}
        <section id="apply" className="bg-ink scroll-mt-20 text-white">
          <div className={cx(WRAP, "grid gap-10 py-20 lg:grid-cols-2")}>
            <div>
              <H2>Become a partner</H2>
              <p className="mt-5 max-w-[500px] text-[17px] leading-relaxed">
                Tell us about your store. Next you confirm your number on WhatsApp and set up your
                page; we review it within a day.
              </p>
              <p className="text-mint-soft mt-6 text-sm">
                Already a partner?{" "}
                <Link href="/signin" className="text-lime hover:text-white">
                  Sign in
                </Link>
              </p>
            </div>
            <form
              action="/store/signup"
              method="get"
              className="text-ink flex flex-col gap-4 rounded-[28px] bg-white p-7"
            >
              <FormField label="Store name" id="fs-store">
                <input
                  id="fs-store"
                  name="storeName"
                  required
                  maxLength={60}
                  className={inputClass}
                />
              </FormField>
              <FormField label="Category" id="fs-cat">
                <select
                  id="fs-cat"
                  name="categoryId"
                  required
                  defaultValue=""
                  className={inputClass}
                >
                  <option value="" disabled>
                    Pick one
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label="Instagram or website" id="fs-link">
                <input id="fs-link" name="link" maxLength={200} className={inputClass} />
              </FormField>
              <FormField label="Your WhatsApp number" id="fs-phone">
                <input
                  id="fs-phone"
                  name="phone"
                  type="tel"
                  inputMode="tel"
                  placeholder="+961"
                  className={inputClass}
                />
              </FormField>
              <button className={cx(buttonClass("primary", "lg", true), "mt-1 text-[17px]")}>
                Apply to join
              </button>
            </form>
          </div>
        </section>
      </main>
      <SiteFooter variant="stores" />
    </>
  );
}

function FormField({
  label,
  id,
  children,
}: {
  label: string;
  id: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}
