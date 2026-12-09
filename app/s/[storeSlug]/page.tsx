import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { claimAction } from "@/app/actions/member";
import Link from "next/link";
import { ActionForm, ShareButton, SubmitButton } from "@/components/forms";
import { StoreAvatar } from "@/components/perks";
import { AppFrame } from "@/components/shells";
import { ButtonLink, Chip, cx, Notice } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { STORE_CONTACT_WORDING } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { areaText, howToUse, perkBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { getPublicStore } from "@/lib/perks/queries";
import { usd } from "@/lib/money";
import { formatDate } from "@/lib/time";

export async function generateMetadata({ params }: PageProps<"/s/[storeSlug]">): Promise<Metadata> {
  const { storeSlug } = await params;
  const [s, user] = await Promise.all([
    db.store.findUnique({ where: { slug: storeSlug }, select: { name: true, demo: true } }),
    getCurrentUser(),
  ]);
  // Demo stores stay unnamed for everyone but demo accounts (lib/demo.ts).
  return { title: s && s.demo === (user?.demo ?? false) ? s.name : "Store" };
}

function igUrl(handle: string) {
  return `https://instagram.com/${handle.replace(/^@/, "")}`;
}

export default async function StorePage({ params }: PageProps<"/s/[storeSlug]">) {
  const { storeSlug } = await params;
  const user = await getCurrentUser();
  const data = await getPublicStore(storeSlug, user?.demo ?? false);
  if (!data) notFound();
  const { store, visible } = data;
  const claims = user?.member
    ? await db.claim.findMany({
        where: { memberId: user.member.id, storeId: store.id },
        select: { perkId: true, code: true, status: true },
      })
    : [];
  const claimed = new Map(claims.map((c) => [c.perkId, c]));
  const cover = store.photos.find((p) => p.kind === "COVER");
  const gallery = store.photos.filter((p) => p.kind === "GALLERY");
  const profile = store.profile;
  const perks = store.perks.filter((p) => visible.has(p.id) || claimed.has(p.id));
  const saved = await db.claim.count({ where: { storeId: store.id, status: "USED" } });
  const sub = [
    store.category.name,
    store.sellType && SELL_TEXT[store.sellType],
    areaText(profile?.area),
  ]
    .filter(Boolean)
    .join(" • ");
  const find = [
    profile?.website && {
      k: "Website",
      v: profile.website.replace(/^https?:\/\//, "").replace(/\/$/, ""),
      href: /^https?:/.test(profile.website) ? profile.website : `https://${profile.website}`,
    },
    profile?.instagram && {
      k: "Instagram",
      v: `@${profile.instagram.replace(/^@/, "")}`,
      href: igUrl(profile.instagram),
    },
    profile?.tiktok && {
      k: "TikTok",
      v: `@${profile.tiktok.replace(/^@/, "")}`,
      href: `https://tiktok.com/@${profile.tiktok.replace(/^@/, "")}`,
    },
    profile?.whatsapp && {
      k: "WhatsApp",
      v: profile.whatsapp,
      href: `https://wa.me/${profile.whatsapp.replace(/\D/g, "")}`,
    },
    profile?.address && { k: "Address", v: profile.address },
    profile?.hours && { k: "Hours", v: profile.hours },
  ].filter(Boolean) as { k: string; v: string; href?: string }[];

  const roundBtn =
    "flex size-11 items-center justify-center rounded-full bg-white text-ink shadow-sm hover:text-emerald";
  const header = (
    <div className="bg-mint relative h-[190px] sm:h-56">
      {cover && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover.url} alt="" className="size-full object-cover" />
      )}
      <Link
        href="/perks"
        aria-label="Back to perks"
        className={cx(roundBtn, "absolute top-4 left-4")}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Link>
      <ShareButton
        text={`${store.name} on Loop`}
        ariaLabel={`Share ${store.name}`}
        className={cx(roundBtn, "absolute top-4 right-4")}
        label={
          <svg
            viewBox="0 0 24 24"
            className="size-5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
          </svg>
        }
      />
    </div>
  );

  return (
    <AppFrame header={header}>
      <div className="flex flex-col gap-6 px-6 pb-10">
        <div className="flex flex-col gap-3">
          <div className="border-mint-line relative z-10 -mt-12 self-start rounded-[22px] border bg-white p-1">
            <StoreAvatar store={store} size="lg" />
          </div>
          <div>
            <h1 className="text-[30px] leading-tight font-medium">{store.name}</h1>
            <p className="text-muted mt-1 text-[16px]">{sub}</p>
            {saved >= 5 && (
              <p className="text-emerald mt-2 text-[15px]">
                {saved.toLocaleString("en-US")} Loop members saved here
              </p>
            )}
          </div>
        </div>

        <section className="flex flex-col gap-3" aria-labelledby="perks-h">
          <h2 id="perks-h" className="text-xl font-medium">
            Perks for members
          </h2>
          {perks.length === 0 && (
            <Notice>No perks available here right now. Check back soon.</Notice>
          )}
          {store.status === "PAUSED" && <Chip tone="amber">Perks paused for now</Chip>}
          {perks.map((perk) => {
            const mine = claimed.get(perk.id);
            const subtitle =
              perk.title ??
              (perk.minSpendCents
                ? `On orders over ${usd(perk.minSpendCents, { compact: true })}`
                : null);
            return (
              <div
                key={perk.id}
                className="border-mint-line overflow-hidden rounded-2xl border bg-white"
              >
                <div className="bg-ink px-4 py-4 text-white">
                  <p className="text-lime text-[30px] leading-tight font-medium">
                    {perkBadge(perk)}
                  </p>
                  {subtitle && <p className="mt-1 text-[16px]">{subtitle}</p>}
                </div>
                <div className="flex flex-col gap-4 p-4">
                  <p className="text-muted text-[14px]">
                    Valid {perk.codeValidDays} days after you claim • one per member
                    {perk.endsAt ? ` • until ${formatDate(perk.endsAt)}` : ""}
                    {` • ${VALID_WHERE_TEXT[perk.validWhere].toLowerCase()}`}
                  </p>
                  {perk.terms && <p className="text-muted -mt-2 text-[14px]">{perk.terms}</p>}
                  {mine ? (
                    <ButtonLink href={`/me/claimed/${mine.code}`} variant="secondary" full>
                      {mine.status === "ISSUED"
                        ? `Your code: ${mine.code}`
                        : mine.status === "USED"
                          ? `Used • ${mine.code}`
                          : mine.status === "EXPIRED"
                            ? `Expired • ${mine.code}`
                            : "See your code"}
                    </ButtonLink>
                  ) : (
                    <ActionForm action={claimAction} className="flex flex-col gap-4">
                      <input type="hidden" name="perkId" value={perk.id} />
                      <input type="hidden" name="slug" value={store.slug} />
                      <label className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          name="optIn"
                          defaultChecked={user?.member?.storeId === store.id}
                          className="accent-emerald mt-0.5 size-[22px] shrink-0"
                        />
                        <span className="text-[15px] leading-snug">
                          <span className="font-medium">
                            {STORE_CONTACT_WORDING.text(store.name)}
                          </span>
                          <br />
                          <span className="text-muted">
                            Name and WhatsApp number, max 2 messages a month. Stop anytime.
                          </span>
                        </span>
                      </label>
                      <SubmitButton full pendingText="Getting your code…">
                        {user?.member ? "Claim my code" : "Join free to claim"}
                      </SubmitButton>
                    </ActionForm>
                  )}
                </div>
              </div>
            );
          })}
        </section>

        {profile?.about && (
          <section>
            <h2 className="text-xl font-medium">About</h2>
            <p className="text-muted mt-2 text-[16px] leading-relaxed">{profile.about}</p>
          </section>
        )}

        {gallery.length > 0 && (
          <section>
            <h2 className="text-xl font-medium">Gallery</h2>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {gallery.map((g) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={g.id}
                  src={g.url}
                  alt=""
                  className="aspect-square w-full rounded-xl object-cover"
                />
              ))}
            </div>
          </section>
        )}

        <section>
          <h2 className="text-xl font-medium">How to use your code here</h2>
          <div className="bg-panel text-muted mt-3 flex items-start gap-3 rounded-2xl p-4 text-[15px]">
            <svg
              viewBox="0 0 24 24"
              className="text-emerald mt-0.5 size-5 shrink-0"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden
            >
              <rect x="3" y="6" width="18" height="12" rx="2" />
              <path d="M3 10h18" />
            </svg>
            {howToUse(store.sellType)}
          </div>
        </section>

        {find.length > 0 && (
          <section>
            <h2 className="text-xl font-medium">Find them</h2>
            <dl className="divide-mint-line mt-2 divide-y text-[16px]">
              {find.map((f) => (
                <div key={f.k} className="flex items-center justify-between gap-4 py-3.5">
                  <dt>{f.k}</dt>
                  <dd className="text-right">
                    {f.href ? (
                      <a
                        href={f.href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="no-underline"
                      >
                        {f.v}
                      </a>
                    ) : (
                      <span className="text-muted">{f.v}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )}
      </div>
    </AppFrame>
  );
}

const SELL_TEXT = { ONLINE: "Online", SOCIAL: "Instagram store", PHYSICAL: "In store" } as const;
