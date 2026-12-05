import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/forms";
import { StoreAvatar } from "@/components/perks";
import { AppFrame } from "@/components/shells";
import { ButtonLink, Chip, Notice } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { normalizeClaimCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { howToUse, perkTitle } from "@/lib/perks/format";
import { usd } from "@/lib/money";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Your code" };

export default async function ClaimedPage({ params }: PageProps<"/me/claimed/[code]">) {
  const { code: raw } = await params;
  const code = normalizeClaimCode(raw);
  const { member } = await requireMember(`/me/claimed/${raw}`);
  const claim = await db.claim.findUnique({
    where: { code },
    include: { perk: true, store: { include: { photos: { where: { reviewStatus: "APPROVED", kind: "LOGO" } } } } },
  });
  // Members see only their own codes.
  if (!claim || claim.memberId !== member.id) notFound();
  const now = new Date();
  const live = claim.status === "ISSUED" && claim.expiresAt > now;

  return (
    <AppFrame back={{ href: "/me", label: "My Loop" }}>
      <div className="flex flex-col items-center gap-6 p-6 text-center">
        <StoreAvatar store={claim.store} size="lg" />
        <div>
          <p className="text-sm text-muted">{claim.store.name}</p>
          <h1 className="text-2xl font-medium">{perkTitle(claim.perk)}</h1>
        </div>
        <div className="w-full rounded-3xl bg-emerald p-6 text-white">
          <p className="text-sm text-mint">Your code</p>
          <p className="mt-1 font-mono text-4xl font-medium tracking-[0.15em] text-lime">{claim.code}</p>
          <p className="mt-3 text-sm text-mint">
            {live ? `Valid until ${formatDate(claim.expiresAt, now)} · one use` : claim.status === "USED" ? `Used on ${formatDate(claim.usedAt ?? now, now)}` : "This code has expired."}
          </p>
        </div>
        {live ? (
          <>
            <div className="flex gap-3">
              <CopyButton text={claim.code} label="Copy code" />
            </div>
            <div className="w-full rounded-2xl bg-panel p-5 text-left">
              <h2 className="font-medium">How to use it</h2>
              <p className="mt-1 text-[15px] text-muted">{howToUse(claim.store.sellType)}</p>
              {claim.perk.minSpendCents && (
                <p className="mt-2 text-sm text-muted">Minimum spend {usd(claim.perk.minSpendCents, { compact: true })}.</p>
              )}
              {claim.perk.terms && <p className="mt-2 text-sm text-muted">{claim.perk.terms}</p>}
            </div>
            <Notice tone="ok">We also sent this code to your WhatsApp.</Notice>
          </>
        ) : (
          <Chip tone={claim.status === "USED" ? "grey" : "amber"}>{claim.status === "USED" ? "Used" : "Expired"}</Chip>
        )}
        {claim.optedIn && (
          <p className="text-sm text-muted">
            You let {claim.store.name} contact you. Change this in <Link href="/me">My Loop</Link>.
          </p>
        )}
        <ButtonLink href="/perks" variant="secondary" full>
          More perks
        </ButtonLink>
      </div>
    </AppFrame>
  );
}
