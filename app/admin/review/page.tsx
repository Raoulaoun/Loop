import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { reviewAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/forms";
import {
  DoneNotice,
  Card,
  Checkbox,
  Chip,
  DefinitionRow,
  Empty,
  PageTitle,
  SectionTitle,
  Textarea,
} from "@/components/ui";
import { db } from "@/lib/db";
import type { Perk, ReviewItem } from "@/lib/generated/prisma/client";
import { usd } from "@/lib/money";
import { perkTitle, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { formatPhone } from "@/lib/phone";
import { getSetting } from "@/lib/settings";
import { SELL_TYPES } from "@/lib/stores/signup";
import { formatDate, formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Review queue" };

const KIND: Record<string, string> = {
  STORE: "New store",
  PERK: "Perk",
  PROFILE: "Store page edit",
  PHOTO: "Photo",
};
const PROFILE_FIELDS = [
  ["about", "About"],
  ["area", "Area"],
  ["address", "Address"],
  ["website", "Website"],
  ["instagram", "Instagram"],
  ["tiktok", "TikTok"],
  ["hours", "Hours"],
] as const;

/** Board H · Review queue. */
export default async function ReviewPage({ searchParams }: PageProps<"/admin/review">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const [items, recent, foundingLeads] = await Promise.all([
    db.reviewItem.findMany({ where: { status: "WAITING" }, orderBy: { createdAt: "asc" } }),
    db.reviewItem.findMany({
      where: { status: { not: "WAITING" } },
      orderBy: { decidedAt: "desc" },
      take: 10,
    }),
    getSetting(db, "foundingCreditLeads"),
  ]);
  return (
    <>
      <PageTitle title="Review queue" sub="Oldest first. The store hears the result on WhatsApp." />
      <DoneNotice value={sp.done} />
      {items.length === 0 ? <Empty>Nothing waiting. Nice.</Empty> : null}
      {await Promise.all(
        items.map(async (item) => (
          <ReviewCard key={item.id} item={item} foundingLeads={foundingLeads} />
        )),
      )}
      {recent.length > 0 && (
        <Card className="flex flex-col gap-3">
          <SectionTitle>Recently decided</SectionTitle>
          <ul className="divide-mint-line flex flex-col divide-y text-sm">
            {recent.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span>
                  {KIND[r.kind]} · <span className="text-muted">{r.note ?? ""}</span>
                </span>
                <span className="text-muted flex items-center gap-2">
                  <Chip tone={r.status === "APPROVED" ? "green" : "red"}>
                    {r.status === "APPROVED"
                      ? "Approved"
                      : r.status === "CHANGES_ASKED"
                        ? "Changes asked"
                        : "Rejected"}
                  </Chip>
                  {r.decidedAt ? formatDateTime(r.decidedAt) : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

async function ReviewCard({ item, foundingLeads }: { item: ReviewItem; foundingLeads: number }) {
  let title: ReactNode = KIND[item.kind];
  let body: ReactNode = null;
  let storeLink: string | null = null;
  let founding: string | null = null;

  if (item.kind === "STORE") {
    const s = await db.store.findUnique({
      where: { id: item.refId },
      include: {
        category: true,
        profile: true,
        photos: { where: { reviewStatus: { in: ["WAITING", "DRAFT"] } } },
        perks: { where: { status: "IN_REVIEW" } },
        users: { include: { user: true } },
        introducer: true,
        intake: true,
        agentReviews: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!s) return null;
    storeLink = `/admin/stores/${s.id}`;
    founding = usd(foundingLeads * s.leadPriceCents);
    const owner = s.users.find((u) => u.role === "STORE_OWNER")?.user;
    title = <>New store · {s.name}</>;
    body = (
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <DefinitionRow label="Category">
            {s.category.name} · {usd(s.leadPriceCents)} per lead
          </DefinitionRow>
          <DefinitionRow label="Sells">
            {SELL_TYPES.find((t) => t.value === s.sellType)?.label}
          </DefinitionRow>
          <DefinitionRow label="Owner">
            {owner?.name} · {owner ? formatPhone(owner.phone) : ""}
          </DefinitionRow>
          {s.intake && (
            <DefinitionRow label="Set up by">
              {s.intake.agent} · {s.intake.dmSource}
            </DefinitionRow>
          )}
          {s.agentReviews[0] && (
            <DefinitionRow label="Agent check">
              {s.agentReviews[0].result === "qualified" ? "Qualified" : "Not qualified"} ·{" "}
              {s.agentReviews[0].reason}
            </DefinitionRow>
          )}
          <DefinitionRow label="Receipts to">
            {s.receiptsBy === "EMAIL" ? s.invoiceEmail : "WhatsApp"}
          </DefinitionRow>
          <DefinitionRow label="Introduced by">
            {s.introducer
              ? `${s.introducer.displayName} (${s.introducer.code})`
              : s.introducerCode
                ? `${s.introducerCode} (no match)`
                : "–"}
          </DefinitionRow>
          {PROFILE_FIELDS.map(([k, label]) =>
            s.profile?.[k] ? (
              <DefinitionRow key={k} label={label}>
                {s.profile[k]}
              </DefinitionRow>
            ) : null,
          )}
        </div>
        <div className="flex flex-col gap-4">
          <Photos photos={s.photos} />
          {s.perks.map((p) => (
            <PerkSummary key={p.id} perk={p} />
          ))}
        </div>
      </div>
    );
  } else if (item.kind === "PERK") {
    const p = await db.perk.findUnique({ where: { id: item.refId }, include: { store: true } });
    if (!p) return null;
    storeLink = `/admin/stores/${p.storeId}`;
    title = (
      <>
        {p.pendingJson ? "Perk edit" : "New perk"} · {p.store.name}
      </>
    );
    body = p.pendingJson ? (
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <p className="text-muted mb-2 text-sm">Live now</p>
          <PerkSummary perk={p} />
        </div>
        <div>
          <p className="text-muted mb-2 text-sm">Proposed</p>
          <PerkSummary
            perk={{
              ...p,
              ...(p.pendingJson as Partial<Perk>),
              endsAt: (p.pendingJson as { endsAt?: string }).endsAt
                ? new Date((p.pendingJson as { endsAt: string }).endsAt)
                : null,
            }}
          />
        </div>
      </div>
    ) : (
      <PerkSummary perk={p} />
    );
  } else if (item.kind === "PROFILE") {
    const s = await db.store.findUnique({ where: { id: item.refId }, include: { profile: true } });
    if (!s?.profile) return null;
    storeLink = `/admin/stores/${s.id}`;
    title = <>Store page edit · {s.name}</>;
    const pending = (s.profile.pendingJson ?? {}) as Record<string, string | null>;
    body = (
      <div className="flex flex-col">
        {PROFILE_FIELDS.map(([k, label]) => {
          const before = s.profile![k] ?? "";
          const after = pending[k] ?? "";
          if (before === after) return null;
          return (
            <DefinitionRow key={k} label={label}>
              <span className="line-through">{before || "–"}</span> →{" "}
              <span className="text-ink">{after || "–"}</span>
            </DefinitionRow>
          );
        })}
      </div>
    );
  } else {
    const ph = await db.storePhoto.findUnique({
      where: { id: item.refId },
      include: { store: true },
    });
    if (!ph) return null;
    storeLink = `/admin/stores/${ph.storeId}`;
    title = (
      <>
        {ph.kind === "LOGO" ? "Logo" : ph.kind === "COVER" ? "Cover photo" : "Gallery photo"} ·{" "}
        {ph.store.name}
      </>
    );
    body = <Photos photos={[ph]} large />;
  }

  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-medium">{title}</h2>
        <span className="text-muted flex items-center gap-3 text-sm">
          Waiting since {formatDateTime(item.createdAt)}
          {storeLink && <Link href={storeLink}>Store</Link>}
        </span>
      </div>
      {body}
      <ActionForm
        action={reviewAction}
        className="border-mint-line flex flex-col gap-3 border-t pt-4"
      >
        <input type="hidden" name="itemId" value={item.id} />
        <Textarea
          name="note"
          rows={2}
          maxLength={300}
          placeholder="Note to the store (needed for changes or rejection)"
          aria-label="Note to the store"
        />
        {founding && (
          <Checkbox
            name="founding"
            defaultChecked
            label={`Add founding credit on approval (${foundingLeads} leads, ${founding})`}
          />
        )}
        <div className="flex flex-wrap gap-2">
          <SubmitButton name="decision" value="approve">
            Approve
          </SubmitButton>
          <SubmitButton name="decision" value="changes" variant="secondary">
            Ask for changes
          </SubmitButton>
          <SubmitButton name="decision" value="reject" variant="danger">
            Reject
          </SubmitButton>
        </div>
      </ActionForm>
    </Card>
  );
}

function Photos({
  photos,
  large,
}: {
  photos: { id: string; url: string; kind: string }[];
  large?: boolean;
}) {
  if (!photos.length) return <p className="text-muted text-sm">No photos.</p>;
  return (
    <div className="flex flex-wrap gap-3">
      {photos.map((p) => (
        <figure key={p.id} className="flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={p.url}
            alt={p.kind}
            className={
              large
                ? "border-mint-line max-h-72 rounded-xl border"
                : "border-mint-line h-24 rounded-xl border object-cover"
            }
          />
          <figcaption className="text-muted text-xs">{p.kind.toLowerCase()}</figcaption>
        </figure>
      ))}
    </div>
  );
}

function PerkSummary({ perk }: { perk: Perk }) {
  return (
    <div className="bg-panel rounded-xl p-4 text-sm">
      <p className="text-base font-medium">{perkTitle(perk)}</p>
      <p className="text-muted mt-1">
        {VALID_WHERE_TEXT[perk.validWhere]} · codes valid {perk.codeValidDays} days
        {perk.minSpendCents ? ` · min ${usd(perk.minSpendCents)}` : ""}
        {perk.endsAt ? ` · ends ${formatDate(perk.endsAt)}` : ""}
        {perk.monthlyClaimCap ? ` · ${perk.monthlyClaimCap} claims a month` : ""}
      </p>
      {perk.terms && <p className="text-muted mt-1">{perk.terms}</p>}
    </div>
  );
}
