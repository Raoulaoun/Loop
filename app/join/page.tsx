import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { JoinShell } from "@/components/auth";
import { JoinForm } from "@/components/join";
import { describeCode } from "@/lib/attribution/lookup";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { recordClickSafely } from "@/lib/links";
import { visitor } from "@/lib/links/visitor";
import { cleanSrc, pickSrc, recordJoinVisit } from "@/lib/members/source";
import { attributionCookies, getPending, safeNext, srcCookie } from "@/lib/pending";
import { formatPhone } from "@/lib/phone";

export const metadata: Metadata = { title: "Get your free Loop card" };

const one = (v: string | string[] | undefined) => [v].flat()[0] || undefined;

/**
 * Member sign-up, one screen: name and WhatsApp number. Keeps ?next= (where to go after),
 * ?src= (saved with the sign-up), ?shop= (a store's own link) and ?invite= (a friend's
 * code, no field for it). "Change number" on the code screen comes back here filled in.
 */
export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const sp = await searchParams;
  const pending = await getPending();
  const back = one(sp.change) && pending?.purpose === "join" ? pending : null;
  const next = safeNext(one(sp.next)) ?? back?.next;
  const user = await getCurrentUser();
  if (user?.member) redirect(next ?? "/perks");

  // A promoter's or friend's code: ?invite=, else ?ref= (promoter links), else the code kept
  // from /r/<code> (loop_ref). At sign-up the kept link code still wins (rule 11).
  const { linkCode } = await attributionCookies();
  const refParam = one(sp.ref)?.trim();
  const ref = refParam && /^[A-Za-z0-9]{3,20}$/.test(refParam) ? refParam.toUpperCase() : null;
  const invite =
    one(sp.invite)?.trim().slice(0, 20) || back?.join?.invite || ref || linkCode || undefined;
  const invitedBy = await describeCode(ref ?? linkCode ?? invite ?? null);
  // A store's own sign-up link: /join?shop=<slug>.
  const shopSlug = one(sp.shop) ?? back?.join?.shop;
  const shopRow = shopSlug
    ? await db.store.findUnique({
        where: { slug: shopSlug },
        select: { slug: true, name: true, status: true, demo: true },
      })
    : null;
  const shop =
    shopRow && ["LIVE", "PAUSED"].includes(shopRow.status) && shopRow.demo === (user?.demo ?? false)
      ? shopRow
      : null;
  // A visit through the shop's link counts as a click on it (lib/links); not for demo shops.
  if (shop && !shop.demo && !back)
    await recordClickSafely({ kind: "SHOP", ref: shop.slug, ...(await visitor()) });
  // Sign-up source (/join?src=ig_bio, or the tag kept from the landing page): rides in a hidden
  // field and is saved on the sign-up and the member (lib/members/source.ts).
  const src = cleanSrc(one(sp.src)) ?? cleanSrc(back?.join?.src) ?? cleanSrc(await srcCookie());
  if (!user?.demo && !back) await recordJoinVisit({ ...(await visitor()), src: pickSrc(src) });

  const nextQ = next ? `?next=${encodeURIComponent(next)}` : "";
  return (
    <JoinShell
      footer={
        <>
          Already a member?{" "}
          <Link href={`/signin${nextQ}`} className="font-medium underline underline-offset-4">
            Sign in
          </Link>
        </>
      }
    >
      {(invitedBy || shop) && (
        <p className="bg-mint text-emerald-deep mx-auto mt-3 w-fit rounded-full px-3.5 py-1 text-[16px]">
          {shop ? (
            <>
              Joining from <strong className="font-medium">{shop.name}</strong>
            </>
          ) : (
            <>
              Invited by <strong className="font-medium">{invitedBy}</strong>
            </>
          )}
        </p>
      )}
      <h1 className="mt-3 text-center text-[26px] leading-tight font-medium tracking-tight">
        Get your free Loop card
      </h1>
      <p className="text-ink/80 mt-2 text-center text-[16px] leading-snug">
        Add your name and WhatsApp number. Once you&apos;re in, you&apos;ll explore all the perks at
        Lebanese shops.
      </p>
      <ul className="mt-3.5 mb-4 grid grid-cols-3 gap-2" aria-label="What you get">
        {PROMISES.map((p) => (
          <li key={p.label} className="flex flex-col items-center gap-1 text-center">
            <span className="bg-mint text-emerald flex size-8 items-center justify-center rounded-full">
              {p.icon}
            </span>
            <span className="text-ink text-[16px] leading-tight">{p.label}</span>
          </li>
        ))}
      </ul>
      <JoinForm
        defaultName={back?.join?.name ?? ""}
        defaultPhone={back ? nationalPart(back.phone) : ""}
        signedInAs={
          user ? `${user.name ? `${user.name} • ` : ""}${formatPhone(user.phone)}` : undefined
        }
        hidden={{ next, shop: shop?.slug, invite, src: src ?? undefined }}
        agreement={
          <>
            We&apos;ll send a code to your WhatsApp. By continuing you agree to our{" "}
            <Link href="/privacy" className="text-emerald underline underline-offset-2">
              Privacy policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className="text-emerald underline underline-offset-2">
              Terms
            </Link>
            .
            {shop && (
              <>
                {" "}
                Joining from {shop.name}&apos;s link also lets {shop.name} contact you. You can opt
                out any time.
              </>
            )}
          </>
        }
      />
    </JoinShell>
  );
}

/** "+96171234567" → "71 234 567" to refill the field after "Change number". */
function nationalPart(e164: string) {
  const f = formatPhone(e164);
  return f.startsWith("+961 ") ? f.slice(5) : e164;
}

const icon = (d: string) => (
  <svg
    viewBox="0 0 24 24"
    className="size-[18px]"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <path d={d} />
  </svg>
);

const PROMISES = [
  {
    label: "Free forever",
    // a gift box
    icon: icon(
      "M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1.5-3-5-3-5-1s3 1 5 1zM12 7c1.5-3 5-3 5-1s-3 1-5 1z",
    ),
  },
  {
    label: "Member discounts",
    // a price tag
    icon: icon("M3 12V4h8l10 10-8 8L3 12zM7.5 8.5h.01"),
  },
  {
    label: "New perks every week",
    // a sparkle
    icon: icon(
      "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z",
    ),
  },
];
