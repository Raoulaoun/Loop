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
  const now = new Date();
  const [leads, pendingDays] = await Promise.all([
    storeLeads(store.id),
    getSetting(db, "pendingDays"),
  ]);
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
      {leads.length === 0 ? (
        <Empty>No leads yet.</Empty>
      ) : (
        <Table head={["Member", "WhatsApp", "Perk", "When", "Charge", ""]}>
          {leads.map((l) => {
            const charge = l.ledger[0];
            const canFlag = !l.dispute && now.getTime() - l.createdAt.getTime() <= windowMs;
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
                <td>
                  {charge ? usd(-charge.amountCents) : usd(l.priceCents)}{" "}
                  {charge?.status === "PENDING" && <Chip tone="amber">Pending</Chip>}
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
