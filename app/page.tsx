import Link from "next/link";
import { PerkCard } from "@/components/perks";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { ButtonLink } from "@/components/ui";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/auth";
import { listVisiblePerks, newThisWeek } from "@/lib/perks/queries";
import { publicStats } from "@/lib/stats";

const STEPS = [
  { n: "1", title: "Join free", body: "Your name and WhatsApp number. We send a code to check it's you. That's it." },
  { n: "2", title: "Claim a perk", body: "Pick a store, tap Claim. Your one-time code arrives on WhatsApp." },
  { n: "3", title: "Save", body: "Use the code online, in DMs or at the till. One code per perk, yours alone." },
];

export default async function Home() {
  const [user, perks, stats] = await Promise.all([getCurrentUser(), listVisiblePerks({ take: 6 }), publicStats()]);
  const fresh = newThisWeek(perks);
  const joinHref = user?.member ? "/perks" : "/join";
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <section className="bg-emerald text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[1.2fr_1fr] md:py-24">
            <div className="flex flex-col items-start gap-6">
              <span className="rounded-full bg-white/10 px-3 py-1 text-sm text-mint">Free membership · Lebanon</span>
              <h1 className="text-4xl leading-[1.1] font-medium md:text-6xl">
                Perks at the stores you love. <span className="text-lime">Free.</span>
              </h1>
              <p className="max-w-lg text-lg text-mint">
                Join Loop with your WhatsApp number and claim discounts at cafés, fashion, beauty, fitness and more. No app, no card, no fee.
              </p>
              <div className="flex flex-wrap gap-3">
                <ButtonLink href={joinHref} variant="lime" size="lg">
                  {user?.member ? "See perks" : "Get in the Loop"}
                </ButtonLink>
                <ButtonLink href="/perks" size="lg" className="border border-white/30 bg-transparent hover:bg-white/10">
                  Browse perks
                </ButtonLink>
              </div>
              {stats.members >= 100 && (
                <p className="text-sm text-mint-soft">
                  {stats.members.toLocaleString("en-US")} members · {stats.stores} stores
                </p>
              )}
            </div>
            <div className="hidden justify-center md:flex">
              <div className="flex aspect-[1.6] w-full max-w-sm flex-col justify-between rounded-3xl bg-ink p-6 shadow-2xl">
                <Logo tone="onInk" className="h-9 w-auto self-start" />
                <div>
                  <p className="text-sm text-mint-soft">Member</p>
                  <p className="text-xl font-medium text-white">Your name here</p>
                  <p className="mt-1 font-mono text-sm tracking-widest text-lime">1042 8813</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-16">
          <h2 className="text-3xl font-medium">How it works</h2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-2xl border border-mint-line bg-white p-6">
                <span className="flex size-10 items-center justify-center rounded-full bg-mint text-lg font-medium text-emerald">{s.n}</span>
                <h3 className="mt-4 text-lg font-medium">{s.title}</h3>
                <p className="mt-1.5 text-[15px] text-muted">{s.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-panel">
          <div className="mx-auto max-w-6xl px-5 py-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-3xl font-medium">Perks right now</h2>
                {fresh > 0 && <p className="mt-1 text-muted">{fresh} new this week</p>}
              </div>
              <Link href="/perks">See all perks →</Link>
            </div>
            {perks.length ? (
              <div className="mt-8 grid gap-3 md:grid-cols-2">
                {perks.map((p) => (
                  <PerkCard key={p.id} perk={p} />
                ))}
              </div>
            ) : (
              <p className="mt-8 text-muted">The first perks are on their way.</p>
            )}
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-5 py-16 md:grid-cols-2">
          <div className="rounded-3xl bg-ink p-8 text-white">
            <h2 className="text-2xl font-medium">Own a store?</h2>
            <p className="mt-2 text-mint">Reach people who opted in to hear from you. Pay only per lead, from a prepaid balance.</p>
            <ButtonLink href="/for-stores" variant="lime" className="mt-6">
              Loop for stores
            </ButtonLink>
          </div>
          <div className="rounded-3xl bg-mint p-8">
            <h2 className="text-2xl font-medium">Got an audience?</h2>
            <p className="mt-2 text-muted">Creators and agencies earn a share of the revenue from the members and stores they bring.</p>
            <ButtonLink href="/earn" className="mt-6">
              Earn with Loop
            </ButtonLink>
          </div>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
