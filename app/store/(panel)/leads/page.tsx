import type { Metadata } from "next";
import { flagAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import {
  DoneNotice,
  ButtonLink,
  Card,
  Chip,
  Empty,
  Input,
  PageTitle,
  Select,
  Table,
} from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { getChristmasWindow, leadChargeType } from "@/lib/christmas";
import { linkSignups } from "@/lib/stores/link";
import { appNow } from "@/lib/clock";
import Link from "next/link";
import { DISPUTE_REASONS } from "@/lib/disputes";
import { usd } from "@/lib/money";
import { perkTitle } from "@/lib/perks/format";
import { formatPhone, whatsappLink } from "@/lib/phone";
import { getSetting } from "@/lib/settings";
import { db } from "@/lib/db";
import { shortName, storeLeads } from "@/lib/stores/leads";
import { formatDay } from "@/lib/time";

export const metadata: Metadata = { title: "Leads" };

/** Board D · Leads. Name and WhatsApp number of opted-in members only. */
export default async function LeadsPage({ searchParams }: PageProps<"/store/leads">) {
  const sp = await searchParams;
  const { store } = await requireStore({ next: "/store/leads" });
  const now = await appNow();
  const w = await getChristmasWindow(db);
  const christmas = sp.tab === "christmas";
  const fromLink = sp.tab === "link";
  const [leads, pendingDays, signups] = await Promise.all([
    storeLeads(store.id, christmas ? { since: w.start, until: w.end } : {}),
    getSetting(db, "pendingDays"),
    linkSignups(store.id),
  ]);
  const tabs = [
    { href: "/store/leads", label: "All leads", on: !christmas && !fromLink },
    {
      href: "/store/leads?tab=christmas",
      label: `Christmas (${w.firstLabel} to ${w.lastLabel.replace(/^\w+ /, "")})`,
      on: christmas,
    },
    { href: "/store/leads?tab=link", label: `From your link (${signups.total})`, on: fromLink },
  ];
  const windowMs = pendingDays * 86_400_000;

  return (
    <>
      <PageTitle
        title="Leads"
        sub="Members who claimed your perk and agreed you can contact them."
        action={
          leads.length > 0 ? (
            <ButtonLink href="/api/store/leads" variant="secondary" prefetch={false}>
              Download CSV
            </ButtonLink>
          ) : undefined
        }
      />
      <DoneNotice value={sp.done} />
      <Card className="bg-mint">
        <h2 className="font-medium">Contact rules</h2>
        <ul className="text-ink-2 mt-2 ml-5 list-disc text-sm leading-relaxed">
          <li>Message each member yourself, one to one, about your own offers.</li>
          <li>Say you found them through Loop. Stop if they ask.</li>
          <li>Don&apos;t share, sell or add their number to groups or broadcast lists.</li>
          <li>Wrong number or no reply? Flag the lead within {pendingDays} days.</li>
        </ul>
      </Card>
      <nav className="flex gap-2" aria-label="Filter leads">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.on ? "page" : undefined}
            className={
              t.on
                ? "bg-emerald rounded-full px-4 py-2 text-sm text-white no-underline hover:text-white"
                : "border-mint-edge text-ink rounded-full border bg-white px-4 py-2 text-sm no-underline"
            }
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {fromLink ? (
        <LinkClients signups={signups} now={now} storeName={store.name} />
      ) : leads.length === 0 ? (
        <Empty>{christmas ? "No Christmas leads." : "No leads yet."}</Empty>
      ) : (
        <Table head={["Member", "WhatsApp", "Perk", "When", "Charge", ""]}>
          {leads.map((l) => {
            const charge = l.ledger[0];
            const type = leadChargeType(l);
            const free = type !== "paid";
            const canFlag =
              !free && !l.dispute && now.getTime() - l.createdAt.getTime() <= windowMs;
            return (
              <tr key={l.id}>
                <td className="font-medium">{shortName(l.member.user.name)}</td>
                <td>
                  <a
                    href={whatsappLink(
                      l.member.user.phone,
                      `Hi ${l.member.user.name?.split(" ")[0] ?? ""}, it's ${store.name}. You claimed our perk on Loop.`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {formatPhone(l.member.user.phone)}
                  </a>
                </td>
                <td className="text-muted">{perkTitle(l.claim.perk)}</td>
                <td className="text-muted">{formatDay(l.createdAt, now)}</td>
                <td data-charge={type}>
                  {type === "own_client" ? (
                    <Chip tone="green">Free (your client)</Chip>
                  ) : type === "free_christmas" ? (
                    <Chip tone="green">Free (Christmas)</Chip>
                  ) : (
                    <>
                      {charge ? usd(-charge.amountCents) : usd(l.priceCents)}{" "}
                      {charge?.status === "PENDING" && <Chip tone="amber">Pending</Chip>}
                    </>
                  )}
                </td>
                <td>
                  {l.dispute ? (
                    <Chip
                      tone={
                        l.dispute.status === "ACCEPTED"
                          ? "green"
                          : l.dispute.status === "REJECTED"
                            ? "red"
                            : "amber"
                      }
                    >
                      {l.dispute.status === "OPEN"
                        ? "Flagged"
                        : l.dispute.status === "ACCEPTED"
                          ? "Refunded"
                          : "Flag declined"}
                    </Chip>
                  ) : canFlag ? (
                    <details className="relative">
                      <summary className="text-emerald cursor-pointer text-sm underline">
                        Flag
                      </summary>
                      <div className="border-mint-line absolute right-0 z-10 mt-2 w-72 rounded-2xl border bg-white p-4 shadow-lg">
                        <ActionForm action={flagAction} className="flex flex-col gap-3">
                          <input type="hidden" name="leadId" value={l.id} />
                          <Select name="reason" defaultValue="" aria-label="Reason">
                            <option value="" disabled>
                              Why?
                            </option>
                            {Object.entries(DISPUTE_REASONS).map(([v, label]) => (
                              <option key={v} value={v}>
                                {label}
                              </option>
                            ))}
                          </Select>
                          <FieldError name="reason" />
                          <Input name="note" placeholder="Note (optional)" maxLength={300} />
                          <SubmitButton size="sm">Send flag</SubmitButton>
                        </ActionForm>
                      </div>
                    </details>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}

/** Members who joined through the store's own link: its clients, free to contact. */
function LinkClients({
  signups,
  now,
  storeName,
}: {
  signups: Awaited<ReturnType<typeof linkSignups>>;
  now: Date;
  storeName: string;
}) {
  const unticked = signups.total - signups.clients.length;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted text-sm">
        People who joined Loop with your link and let you contact them. They&apos;re your clients:
        their leads here are always free.
        {unticked > 0 &&
          ` ${unticked} more joined with your link but chose not to be contacted, so only the count shows.`}
      </p>
      {signups.clients.length === 0 ? (
        <Empty>No sign-ups from your link yet. Share it from your Overview.</Empty>
      ) : (
        <Table head={["Member", "WhatsApp", "Joined"]}>
          {signups.clients.map((m) => (
            <tr key={m.id} data-link-client>
              <td className="font-medium">{shortName(m.user.name)}</td>
              <td>
                <a
                  href={whatsappLink(
                    m.user.phone,
                    `Hi ${m.user.name?.split(" ")[0] ?? ""}, it's ${storeName}. Thanks for joining Loop with our link.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {formatPhone(m.user.phone)}
                </a>
              </td>
              <td className="text-muted">{formatDay(m.joinedAt, now)}</td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}
