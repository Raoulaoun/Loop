import Link from "next/link";
import {
  Eyebrow,
  Faq,
  FeatureIcon,
  H1,
  H2,
  Photo,
  PerkTile,
  StepCard,
  WRAP,
} from "@/components/marketing";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { ButtonLink, cx } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { shortBadge } from "@/lib/perks/format";
import { listVisiblePerks } from "@/lib/perks/queries";

// Landing page, from "Landing page (new)" in the Claude Design file.

const FEATURES = [
  {
    icon: "tag",
    title: "Real discounts",
    body: "Deals stores keep for members, not the ones everyone already sees.",
  },
  {
    icon: "card",
    title: "One card, many stores",
    body: "Fashion, beauty, cafés, fitness. New perks drop every week.",
  },
  {
    icon: "lock",
    title: "You stay in control",
    body: "A store only gets your details if you tick the box for that store.",
  },
] as const;

const SHOPS = [
  {
    src: "/images/online-shopping.jpg",
    title: "Online and Instagram stores",
    body: "Paste your code at checkout or send it with your DM order.",
  },
  {
    src: "/images/boutique.jpg",
    title: "Boutiques and shops",
    body: "Show your Loop code at the till. The store checks it in seconds.",
  },
  {
    src: "/images/cafe-friends.jpg",
    title: "Cafés, gyms and more",
    body: "Free extras and member prices on the things you do every week.",
  },
];

const FAQ = [
  {
    q: "Is it really free?",
    a: "Yes. Stores pay Loop when a member chooses to hear from them. Members never pay anything.",
  },
  {
    q: "Do I need an app?",
    a: "No. Loop works in your browser and your codes arrive on WhatsApp. Add Loop to your home screen if you like.",
  },
  {
    q: "Will stores spam me?",
    a: "Only stores you tick the box for can contact you, about their own offers, and at most twice a month. Tell them to stop and they must.",
  },
  {
    q: "How many times can I use a perk?",
    a: "Each perk gives you one code, used once, before the date shown on it. Claim different perks as often as you like.",
  },
];

export default async function Home() {
  const user = await getCurrentUser();
  const perks = await listVisiblePerks({ take: 5, demo: user?.demo ?? false });
  const joinHref = user?.member ? "/perks" : "/join";
  const sample = perks[0];
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        {/* Hero */}
        <section className={cx(WRAP, "grid items-center gap-12 py-14 md:py-16 lg:grid-cols-2")}>
          <div className="flex flex-col items-start">
            <Eyebrow>Free membership • Lebanon</Eyebrow>
            <H1 className="mt-7">Stop paying full price at the stores you love.</H1>
            <p className="text-muted mt-8 max-w-[520px] text-lg leading-relaxed md:text-[19px]">
              Loop is one free card that unlocks member discounts at Lebanese shops, online stores
              and cafés. Join once, save everywhere.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <ButtonLink href={joinHref} size="lg" className="text-[17px]">
                {user?.member ? "See your perks" : "Get in the Loop, free"}
              </ButtonLink>
              <Link href="/perks" className="text-[17px] no-underline">
                See the perks
              </Link>
            </div>
            <p className="text-muted mt-8 text-sm">
              Takes a minute • confirmed on WhatsApp • no app to download
            </p>
          </div>
          <div className="relative">
            <Photo
              src="/images/hero-shoppers.jpg"
              className="h-[380px] rounded-[28px] md:h-[520px]"
            />
            <div className="bg-ink absolute top-8 -left-3 rounded-2xl px-[18px] py-4 shadow-xl">
              <p className="text-mint-soft text-[13px]">Your code</p>
              <p className="mt-1 text-xl font-medium tracking-[0.06em] text-white">LOOP-7K2M</p>
              <p className="text-lime mt-1 text-sm">
                {sample
                  ? `${shortBadge(sample)} at ${sample.store.name}`
                  : "15% off at your favourite store"}
              </p>
            </div>
            <div className="bg-lime text-ink absolute right-[-8px] bottom-[72px] rounded-xl px-4 py-2.5 font-medium shadow-lg">
              You saved $12
            </div>
          </div>
        </section>

        {/* Three reasons */}
        <section className="border-mint-line bg-panel border-y">
          <div className={cx(WRAP, "grid gap-8 py-12 md:grid-cols-3")}>
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <FeatureIcon name={f.icon} />
                <div>
                  <h3 className="text-lg font-medium">{f.title}</h3>
                  <p className="text-muted mt-1.5 text-[15px] leading-relaxed">{f.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Made for how Lebanon shops */}
        <section className={cx(WRAP, "py-20")}>
          <H2>Made for how Lebanon shops</H2>
          <p className="text-muted mt-4 max-w-[620px] text-[17px] leading-relaxed">
            Whether you order from Instagram, check out online or walk into your favourite shop,
            your Loop code works the same way.
          </p>
          <div className="mt-9 grid gap-5 md:grid-cols-3">
            {SHOPS.map((s) => (
              <div key={s.title}>
                <Photo src={s.src} className="h-[260px] rounded-[20px] lg:h-[340px]" />
                <h3 className="mt-5 text-lg font-medium">{s.title}</h3>
                <p className="text-muted mt-3 text-[15px] leading-relaxed">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Three steps */}
        <section id="how" className="bg-emerald scroll-mt-20 text-white">
          <div className={cx(WRAP, "py-20")}>
            <H2>Three steps to your first saving</H2>
            <div className="text-ink mt-10 grid gap-5 md:grid-cols-3">
              <StepCard
                n="1"
                title="Join free"
                body="Your name and WhatsApp number. We send a code to confirm it's you."
              />
              <StepCard
                n="2"
                title="Pick your perks"
                body="Browse the stores, tap a deal and get your own one-time code."
              />
              <StepCard
                n="3"
                lime
                title="Save"
                body="Use it online or in store. Send your receipt to enter the monthly giveaway."
              />
            </div>
            <ButtonLink href={joinHref} variant="lime" size="lg" className="mt-10 text-[17px]">
              {user?.member ? "See your perks" : "Get in the Loop"}
            </ButtonLink>
          </div>
        </section>

        {/* Perks this week */}
        <section className={cx(WRAP, "py-20")}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <H2>Perks this week</H2>
            <Link href="/perks" className="text-[17px] underline underline-offset-4">
              See all perks
            </Link>
          </div>
          {perks.length ? (
            <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
              {perks.map((p) => (
                <PerkTile key={p.id} perk={p} />
              ))}
            </div>
          ) : (
            <p className="text-muted mt-8">The first perks are on their way.</p>
          )}
        </section>

        {/* Why free + stores */}
        <section className={cx(WRAP, "grid gap-5 pb-20 md:grid-cols-2")}>
          <div className="border-mint-line bg-panel rounded-[28px] border p-9">
            <h2 className="text-[28px] font-medium">Why is Loop free?</h2>
            <p className="text-muted mt-4 text-[16px] leading-[1.75]">
              Stores want to meet new customers, so they offer their best deals to Loop members.
              When you claim a perk, you can choose to let that store contact you. That&apos;s how
              we&apos;re paid. You never pay, and no store gets your number unless you say so.
            </p>
          </div>
          <div className="bg-ink rounded-[28px] p-9 text-white">
            <h2 className="text-[28px] font-medium">Own a store?</h2>
            <p className="mt-4 text-[16px] leading-[1.75]">
              Get a free page on Loop and new customers who asked to hear from you. Pay only for the
              leads you get.
            </p>
            <ButtonLink href="/for-stores" variant="lime" className="mt-6 text-[16px]">
              Loop for stores
            </ButtonLink>
          </div>
        </section>

        {/* Questions */}
        <section className="mx-auto w-full max-w-[860px] px-5 pb-20">
          <h2 className="text-[34px] font-medium md:text-[40px]">Questions</h2>
          <div className="mt-4">
            <Faq items={FAQ} />
          </div>
        </section>

        {/* Final call */}
        <section className="bg-emerald text-white">
          <div className={cx(WRAP, "flex flex-col items-center py-20 text-center")}>
            <H2 className="md:text-[52px]">Your next order could cost less.</H2>
            <ButtonLink href={joinHref} variant="lime" size="lg" className="mt-6 text-[17px]">
              {user?.member ? "See your perks" : "Get in the Loop, free"}
            </ButtonLink>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
