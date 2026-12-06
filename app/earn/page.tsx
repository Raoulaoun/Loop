import type { Metadata } from "next";
import Link from "next/link";
import { partnerApplyAction } from "@/app/actions/auth";
import { SignedInAs } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Eyebrow, H1, H2, Photo, StepCard, WRAP } from "@/components/marketing";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { ButtonLink, cx, inputClass, Notice } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { getAllSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Earn with Loop" };

// "Earn with Loop (partners)" in the Claude Design file.

const pct = (bps: number) =>
  `${(bps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;

export default async function EarnPage() {
  const [user, s] = await Promise.all([getCurrentUser(), getAllSettings(db)]);
  const share = pct(s.partnerShareBps);
  const months = s.partnerMonths;
  const fraction = s.partnerShareBps === 2_500 ? "a quarter" : `${share}`;

  const ways = [
    {
      src: "/images/cafe-friends.jpg",
      t: "Creators and pages",
      b: "Influencers, deal pages, media brands, university clubs.",
      gain: `${share} of member revenue for ${months} months`,
    },
    {
      src: "/images/store-owner.jpg",
      t: "Store introducers",
      b: "Know shop owners? Bring them to Loop.",
      gain: `${pct(s.introducerShareBps)} of the store's top-ups for ${s.introducerMonths} months`,
    },
    {
      src: "/images/online-shopping.jpg",
      t: "Members",
      b: "Already in the Loop? Invite friends with your own code from My Loop.",
      gain: "Your invite code is on your Loop card",
    },
  ];

  const rules = [
    {
      t: "Real members only",
      b: "A member counts once their number is verified and they claim a perk.",
    },
    {
      t: `Yours for ${months} months`,
      b: "The code used at sign-up decides who brought them. It never changes.",
    },
    {
      t: "Paid monthly",
      b: `From ${usd(s.payoutMinimumCents, { compact: true })} earned, after a ${s.payoutHoldDays}-day hold for refunds.`,
    },
    {
      t: "Privacy first",
      b: "You see totals and earnings, never members' names or numbers.",
    },
  ];

  return (
    <>
      <SiteHeader variant="earn" />
      <main className="flex-1">
        {/* Hero */}
        <section className={cx(WRAP, "grid items-center gap-12 py-14 md:py-16 lg:grid-cols-2")}>
          <div className="flex flex-col items-start">
            <Eyebrow>Earn with Loop</Eyebrow>
            <H1 className="mt-7">Share Loop. Earn {share} of what your members bring in.</H1>
            <p className="text-muted mt-8 max-w-[540px] text-lg leading-relaxed md:text-[19px]">
              Creators, pages and community leaders get their own Loop code. Every member who joins
              with it is yours for {months} months, and you earn {fraction} of the revenue they
              generate.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <ButtonLink href="#apply" size="lg" className="text-[17px]">
                Become a partner
              </ButtonLink>
              <Link href="#how" className="text-[17px] no-underline">
                How it works
              </Link>
            </div>
          </div>
          <div className="bg-ink mx-auto w-full max-w-[496px] rounded-[28px] p-7 text-white">
            <div className="flex items-center justify-between gap-3">
              <span className="text-mint-soft text-sm">Your partner code</span>
              <span className="bg-lime text-ink rounded-md px-2.5 py-0.5 text-sm tracking-[0.06em]">
                YOURPAGE
              </span>
            </div>
            <p className="text-mint-soft mt-6 text-sm">Earned this month</p>
            <p className="mt-1 text-[44px] leading-none font-medium">$184</p>
            <div className="mt-6 grid grid-cols-3 gap-2.5">
              {[
                ["Members", "312"],
                ["Active", "96"],
                ["Your share", share],
              ].map(([k, v], i) => (
                <div key={k} className="bg-ink-2 rounded-xl px-3 py-2.5">
                  <p className="text-mint-soft text-xs">{k}</p>
                  <p className={cx("mt-1 text-xl", i === 2 ? "text-lime" : "text-white")}>{v}</p>
                </div>
              ))}
            </div>
            <p className="text-mint-soft mt-6 text-[13px]">
              Paid monthly • every number visible in your dashboard
            </p>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="bg-emerald scroll-mt-20 text-white">
          <div className={cx(WRAP, "py-20")}>
            <H2>How it works</H2>
            <div className="text-ink mt-10 grid gap-4 md:grid-cols-3">
              <StepCard
                n="1"
                title="Get your code"
                body="Apply, we approve you, and you get a code and a link of your own."
              />
              <StepCard
                n="2"
                title="Share it"
                body="In reels, stories, your bio or your group chats. Label it as a paid partnership."
              />
              <StepCard
                n="3"
                title="Members join and save"
                body={`Everyone who joins with your code is linked to you for ${months} months.`}
              />
            </div>
            <div className="text-ink mt-4">
              <StepCard
                n="4"
                lime
                title="Get paid monthly"
                body={`${share} of the revenue your members generate, whatever Loop earns from them.`}
              />
            </div>
          </div>
        </section>

        {/* Three ways */}
        <section className={cx(WRAP, "py-20")}>
          <H2>Three ways to earn</H2>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {ways.map((w) => (
              <div
                key={w.t}
                className="border-mint-line overflow-hidden rounded-[22px] border bg-white"
              >
                <Photo src={w.src} className="h-[200px]" />
                <div className="p-6">
                  <h3 className="text-xl font-medium">{w.t}</h3>
                  <p className="text-muted mt-3 text-[15px] leading-relaxed">{w.b}</p>
                  <p className="text-emerald mt-3 font-medium">{w.gain}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Rules */}
        <section className="border-mint-line bg-panel border-y">
          <div className={cx(WRAP, "grid gap-10 py-16 lg:grid-cols-[1fr_1.5fr]")}>
            <div>
              <h2 className="text-[34px] font-medium md:text-[40px]">Fair, clear rules</h2>
              <p className="text-muted mt-4 max-w-[400px] text-[16px] leading-relaxed">
                So every partner is paid for real members, and every member is treated well.
              </p>
            </div>
            <dl className="grid gap-x-12 gap-y-5 sm:grid-cols-2">
              {rules.map((r) => (
                <div key={r.t}>
                  <dt className="text-lg font-medium">{r.t}</dt>
                  <dd className="text-muted mt-1 text-[15px] leading-relaxed">{r.b}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* Apply */}
        <section id="apply" className={cx(WRAP, "grid scroll-mt-20 gap-10 py-20 lg:grid-cols-2")}>
          <div>
            <H2>Become a partner</H2>
            <p className="text-muted mt-5 max-w-[500px] text-[17px] leading-relaxed">
              Tell us where you&apos;d share Loop. We review every application and reply on
              WhatsApp.
            </p>
            {user?.partner && (
              <Link href="/partner" className="mt-6 inline-block">
                Open your partner dashboard
              </Link>
            )}
          </div>
          <div className="border-mint-line bg-panel rounded-[28px] border p-7">
            {user?.partner ? (
              <Notice tone="ok">You&apos;ve already applied. We&apos;ll reply on WhatsApp.</Notice>
            ) : (
              <>
                {user && (
                  <SignedInAs
                    name={user.name}
                    phone={user.phone}
                    next="/earn#apply"
                    what="You'll apply with this account."
                    className="mb-4"
                  />
                )}
                <ActionForm action={partnerApplyAction} className="flex flex-col gap-4">
                  <EarnField label="Your name or page name" id="displayName">
                    <input
                      id="displayName"
                      name="displayName"
                      required
                      maxLength={80}
                      defaultValue={user?.name ?? ""}
                      className={inputClass}
                    />
                    <FieldError name="displayName" />
                  </EarnField>
                  {user?.name && <input type="hidden" name="name" value={user.name} />}
                  <EarnField label="I want to" id="type">
                    <select id="type" name="type" defaultValue="CREATOR" className={inputClass}>
                      <option value="CREATOR">Share Loop with my audience</option>
                      <option value="STORE_INTRODUCER">Introduce stores to Loop</option>
                    </select>
                    <FieldError name="type" />
                  </EarnField>
                  <EarnField label="Main link (Instagram, TikTok, website)" id="link">
                    <input id="link" name="link" maxLength={200} className={inputClass} />
                  </EarnField>
                  <EarnField label="Audience size" id="audience">
                    <select
                      id="audience"
                      name="audience"
                      defaultValue="Under 5,000"
                      className={inputClass}
                    >
                      {["Under 5,000", "5,000 to 20,000", "20,000 to 100,000", "Over 100,000"].map(
                        (o) => (
                          <option key={o}>{o}</option>
                        ),
                      )}
                    </select>
                  </EarnField>
                  {!user && (
                    <EarnField label="WhatsApp number" id="phone">
                      <input
                        id="phone"
                        name="phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+961"
                        className={inputClass}
                      />
                      <FieldError name="phone" />
                    </EarnField>
                  )}
                  <SubmitButton full pendingText="Sending…">
                    Apply
                  </SubmitButton>
                </ActionForm>
              </>
            )}
          </div>
        </section>
      </main>
      <SiteFooter variant="earn" />
    </>
  );
}

function EarnField({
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
