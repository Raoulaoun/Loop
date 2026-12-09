import { StoreAvatar } from "@/components/perks";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyButton } from "@/components/forms";
import { buttonClass } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { normalizeClaimCode } from "@/lib/codes";
import { db } from "@/lib/db";
import { howToUse, perkBadge } from "@/lib/perks/format";
import { usd } from "@/lib/money";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Your code" };

export default async function ClaimedPage({ params }: PageProps<"/me/claimed/[code]">) {
  const { code: raw } = await params;
  const code = normalizeClaimCode(raw);
  const { member } = await requireMember(`/me/claimed/${raw}`);
  const claim = await db.claim.findUnique({
    where: { code },
    include: {
      perk: true,
      store: {
        include: {
          profile: true,
          photos: { where: { kind: "LOGO", reviewStatus: "APPROVED" }, take: 1 },
        },
      },
    },
  });
  // Members see only their own codes.
  if (!claim || claim.memberId !== member.id) notFound();
  const now = new Date();
  const live = claim.status === "ISSUED" && claim.expiresAt > now;

  const shop =
    claim.store.sellType === "PHYSICAL" ||
    !(claim.store.profile?.website || claim.store.profile?.instagram)
      ? `/s/${claim.store.slug}`
      : claim.store.profile?.website
        ? /^https?:/.test(claim.store.profile.website)
          ? claim.store.profile.website
          : `https://${claim.store.profile.website}`
        : `https://instagram.com/${claim.store.profile!.instagram!.replace(/^@/, "")}`;
  const external = shop.startsWith("http");

  return (
    <div className="bg-emerald flex min-h-dvh flex-1 flex-col text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-6 pt-5 pb-8">
        <div className="flex justify-end">
          <Link href="/me" aria-label="Close" className="-mr-2 p-2 text-white hover:text-white">
            <svg
              viewBox="0 0 24 24"
              className="size-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </Link>
        </div>
        {claim.store.photos.length ? (
          <div className="mt-4 flex justify-center">
            <StoreAvatar store={claim.store} size="lg" />
          </div>
        ) : (
          <svg
            viewBox="-2 2 46 30"
            className="mx-auto mt-4 h-14 w-auto"
            fill="none"
            strokeWidth="5"
            aria-hidden
          >
            <circle cx="13" cy="17" r="12" stroke="#FFFFFF" />
            <circle cx="29" cy="17" r="12" stroke="#C6F05A" />
            <path d="M17.10 5.72 A12 12 0 0 1 23.79 11.74" stroke="#0F6B5C" strokeWidth="9" />
            <path d="M17.10 5.72 A12 12 0 0 1 23.79 11.74" stroke="#FFFFFF" />
            <path d="M24.90 28.28 A12 12 0 0 1 18.21 22.26" stroke="#0F6B5C" strokeWidth="9" />
            <path d="M24.90 28.28 A12 12 0 0 1 18.21 22.26" stroke="#C6F05A" />
          </svg>
        )}
        <h1 className="mt-4 text-center text-[30px] font-medium">
          {live ? "Your code is ready" : claim.status === "USED" ? "Code used" : "Code expired"}
        </h1>
        <p className="mt-2 text-center text-[17px] leading-snug">
          {perkBadge(claim.perk)} at {claim.store.name}.
          {live && " We also sent it to your WhatsApp."}
        </p>
        <div className="text-ink mt-7 flex flex-col items-center rounded-[22px] bg-white px-5 py-6 text-center">
          <p className="text-muted text-[15px]">Your code</p>
          <p data-code className="mt-2 text-[38px] leading-none font-medium tracking-[0.08em]">
            {claim.code}
          </p>
          {live && (
            <CopyButton
              text={claim.code}
              label="Copy code"
              className={`${buttonClass("secondary", "md")} mt-5 px-5`}
            />
          )}
          <p className="text-muted mt-4 text-[15px]">
            {live
              ? `Expires ${formatDate(claim.expiresAt, now)} • one use`
              : claim.status === "USED"
                ? `Used on ${formatDate(claim.usedAt ?? now, now)}`
                : `Expired on ${formatDate(claim.expiresAt, now)}`}
          </p>
        </div>
        {live && (
          <div className="text-mint mt-5 text-center text-[15px]">
            <p>{howToUse(claim.store.sellType)}</p>
            {claim.perk.minSpendCents && (
              <p className="mt-1">
                Minimum spend {usd(claim.perk.minSpendCents, { compact: true })}.
              </p>
            )}
            {claim.perk.terms && <p className="mt-1">{claim.perk.terms}</p>}
          </div>
        )}
        {claim.optedIn && (
          <p className="text-mint-soft mt-4 text-center text-sm">
            You let {claim.store.name} contact you. Change this in{" "}
            <Link href="/me" className="text-white underline hover:text-white">
              My Loop
            </Link>
            .
          </p>
        )}
        <div className="mt-auto flex flex-col items-center gap-4 pt-10">
          {live ? (
            <a
              href={shop}
              {...(external ? { target: "_blank", rel: "noopener noreferrer nofollow" } : {})}
              className={`${buttonClass("lime", "lg", true)} text-[17px]`}
            >
              Shop at {claim.store.name}
            </a>
          ) : (
            <Link href="/perks" className={`${buttonClass("lime", "lg", true)} text-[17px]`}>
              Find more perks
            </Link>
          )}
          <Link
            href="/me"
            className="text-[16px] text-white underline underline-offset-4 hover:text-white"
          >
            See all my codes
          </Link>
        </div>
      </div>
    </div>
  );
}
