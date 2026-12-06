import type { Metadata } from "next";
import { CopyButton, ShareButton } from "@/components/forms";
import { PanelFrame } from "@/components/shells";
import Link from "next/link";
import { buttonClass, Notice } from "@/components/ui";
import { getAllSettings } from "@/lib/settings";
import { requirePartner } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { creatorRevenue, introducerRevenue, payableFor, shareCents } from "@/lib/partners/earnings";
import { partnerLink } from "@/lib/partners/manage";
import {
  addDays,
  addMonths,
  beirutMonthRange,
  formatDate,
  formatMonthKey,
  monthKey,
} from "@/lib/time";

export const metadata: Metadata = { title: "Partner dashboard" };

/** Partner dashboard: totals only, never members' details. */
export default async function PartnerPage() {
  const user = await requirePartner();
  const partner = await db.partner.findUniqueOrThrow({ where: { userId: user.id } });
  const now = new Date();
  const { start } = beirutMonthRange(now);
  const intro = partner.type === "STORE_INTRODUCER";
  const holdDays = (await getAllSettings(db)).payoutHoldDays;
  const thisMonth = monthKey(now);
  const [signups, active, leads, stores, liveStores, earnings, pay, revenueNow] = await Promise.all(
    [
      db.member.count({ where: { partnerId: partner.id } }),
      db.member.count({ where: { partnerId: partner.id, activatedAt: { not: null } } }),
      db.lead.count({ where: { member: { partnerId: partner.id } } }),
      db.store.count({ where: { introducerId: partner.id } }),
      db.store.count({ where: { introducerId: partner.id, status: { in: ["LIVE", "PAUSED"] } } }),
      db.partnerEarning.findMany({
        where: { partnerId: partner.id },
        orderBy: { month: "desc" },
        take: 12,
      }),
      payableFor(partner.id, now),
      intro
        ? introducerRevenue(partner.id, partner.months, thisMonth)
        : creatorRevenue(partner.id, partner.months, thisMonth),
    ],
  );
  const earnedNow = Math.max(0, shareCents(revenueNow, partner.shareBps));
  const link = partnerLink(partner.code ?? "");
  const pct = (partner.shareBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
  const handle = partner.link?.match(/(?:instagram\.com|tiktok\.com)\/@?([\w.]+)/i)?.[1];
  const chip = handle ? `@${handle}` : partner.displayName;

  // Last six months, oldest first; this month is the running figure.
  const months = Array.from({ length: 6 }, (_, i) =>
    monthKey(addMonths(addDays(start, 14), i - 5)),
  );
  const byMonth = new Map(earnings.map((e) => [e.month, e.shareCents]));
  const bars = months.map((m) => ({
    m,
    cents: m === thisMonth ? earnedNow : Math.max(0, byMonth.get(m) ?? 0),
  }));
  const top = Math.max(...bars.map((b) => b.cents));
  const short = (m: string) => formatMonthKey(m).slice(0, 3);

  const hero = (
    <div className="text-white">
      <p className="text-mint-soft text-[15px]">Earned this month</p>
      <p className="mt-1 text-[44px] leading-none font-medium">{usd(earnedNow)}</p>
      <p className="text-mint-soft mt-2 text-[15px]">
        {pct}% of {usd(Math.max(0, revenueNow))} {intro ? "store top-ups" : "member revenue"}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-2.5">
        <div className="bg-ink-2 rounded-xl px-3 py-2.5">
          <p className="text-mint-soft text-[13px]">On hold ({holdDays} days)</p>
          <p className="text-[20px] font-medium">{usd(pay.onHoldCents)}</p>
        </div>
        <div className="bg-ink-2 rounded-xl px-3 py-2.5">
          <p className="text-mint-soft text-[13px]">
            {pay.payable ? "Next payout" : `Paid from ${usd(pay.minimumCents, { compact: true })}`}
          </p>
          <p className="text-lime text-[20px] font-medium">{usd(pay.dueCents)}</p>
        </div>
      </div>
    </div>
  );

  return (
    <PanelFrame
      area="Partners"
      nav={[{ href: "/partner", label: "Dashboard", exact: true }]}
      phone={{
        title: "Loop partner",
        chip,
        head: hero,
        tabs: [{ href: "/partner", label: "Dashboard", exact: true }],
      }}
    >
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4">
        <div className="hidden lg:block">
          <h1 className="text-[28px] font-medium">{partner.displayName}</h1>
          <div className="bg-ink mt-4 rounded-[22px] p-6">{hero}</div>
        </div>
        {partner.status === "PAUSED" && (
          <Notice tone="warn">
            Your partnership is paused: new sign-ups with your code aren&apos;t counted. Contact
            Loop.
          </Notice>
        )}
        {partner.status === "APPLIED" && (
          <Notice>Your application is being reviewed. We&apos;ll message you on WhatsApp.</Notice>
        )}

        {partner.code && (
          <section className="border-mint-line rounded-2xl border bg-white p-4">
            <p className="text-muted text-[15px]">{intro ? "Your introducer code" : "Your code"}</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-[26px] font-medium tracking-[0.08em]">
                {partner.code}
              </span>
              {intro ? (
                <CopyButton
                  text={partner.code}
                  label="Copy code"
                  className={buttonClass("secondary", "md")}
                />
              ) : (
                <CopyButton
                  text={link}
                  label="Copy link"
                  className={buttonClass("secondary", "md")}
                />
              )}
            </div>
            {intro ? (
              <p className="text-muted mt-3 text-sm">
                Stores type this code in &ldquo;Introduced by&rdquo; when they sign up.
              </p>
            ) : (
              <div className="mt-3 flex items-center justify-between gap-3">
                <a href={link} className="min-w-0 truncate text-[15px] no-underline">
                  {link.replace(/^https?:\/\//, "")}
                </a>
                <ShareButton
                  text={`Get free perks at stores across Lebanon with Loop. Use my code ${partner.code}.`}
                  url={link}
                />
              </div>
            )}
          </section>
        )}

        <div className="grid grid-cols-3 gap-2.5">
          {(intro
            ? [
                ["Stores", stores],
                ["Live", liveStores],
                ["Members", signups],
              ]
            : [
                ["Sign-ups", signups],
                ["Active", active],
                ["Leads", leads],
              ]
          ).map(([k, v]) => (
            <div key={k} className="border-mint-line rounded-2xl border bg-white px-3 py-3">
              <p className="text-muted text-[13px]">{k}</p>
              <p className="text-[24px] font-medium">{Number(v).toLocaleString("en-US")}</p>
            </div>
          ))}
        </div>

        <section className="border-mint-line rounded-2xl border bg-white p-4">
          <h2 className="text-lg font-medium">Earnings, last 6 months</h2>
          {top === 0 ? (
            <p className="text-muted mt-2 text-[15px]">
              Your earnings will show here as your members claim perks.
            </p>
          ) : (
            <figure className="mt-4">
              <div
                className="flex h-[130px] items-end gap-3"
                role="img"
                aria-label={bars.map((b) => `${formatMonthKey(b.m)} ${usd(b.cents)}`).join(", ")}
              >
                {bars.map((b) => (
                  <div
                    key={b.m}
                    className="flex h-full flex-1 flex-col justify-end"
                    title={`${formatMonthKey(b.m)}: ${usd(b.cents)}`}
                  >
                    <div
                      className={
                        b.m === thisMonth ? "bg-emerald rounded-t-md" : "rounded-t-md bg-[#9FE1CB]"
                      }
                      style={{ height: `${Math.max(2, (b.cents / top) * 100)}%` }}
                    />
                  </div>
                ))}
              </div>
              <figcaption className="text-muted mt-2 flex gap-3 text-[13px]">
                {bars.map((b) => (
                  <span key={b.m} className="flex-1 text-center">
                    {short(b.m)}
                  </span>
                ))}
              </figcaption>
            </figure>
          )}
        </section>

        <section className="border-mint-line rounded-2xl border bg-white p-4">
          <h2 className="text-lg font-medium">Payouts</h2>
          {earnings.length === 0 ? (
            <p className="text-muted mt-2 text-[15px]">
              Earnings are worked out on the 2nd of each month for the month before.
            </p>
          ) : (
            <ul className="divide-mint-line mt-1 divide-y">
              {earnings.map((e) => (
                <li
                  key={e.id}
                  data-month={e.month}
                  className="flex items-start justify-between gap-3 py-3 text-[16px]"
                >
                  <span className="whitespace-nowrap">{formatMonthKey(e.month)}</span>
                  <span className="text-right">
                    <span data-share>{usd(e.shareCents)}</span>
                    <span className="text-muted">
                      {" • "}
                      {e.paidAt ? "Paid" : e.holdUntil > now ? "On hold" : "Due"}
                    </span>
                    {!e.paidAt && e.holdUntil > now && (
                      <span className="text-muted block text-[13px]">
                        until {formatDate(e.holdUntil, now)}
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-muted text-[15px]">
          {intro
            ? `You earn ${pct}% of cash top-ups from stores you introduce, for ${partner.months} months after each goes live.`
            : `You earn ${pct}% of lead revenue from members who join with your code, for ${partner.months} months after each joins. Members count once they verify their number and claim a perk.`}{" "}
          You see totals only, never members&apos; details.{" "}
          <Link href="/terms#partners" className="underline underline-offset-2">
            Partner terms
          </Link>
        </p>
      </div>
    </PanelFrame>
  );
}
