import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { claimAction } from "@/app/actions/member";
import { ActionForm, SubmitButton } from "@/components/forms";
import { StoreAvatar } from "@/components/perks";
import { AppFrame } from "@/components/shells";
import { ButtonLink, Card, Checkbox, Chip, Notice } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { STORE_CONTACT_WORDING } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { perkTitle, howToUse, shortBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { getPublicStore } from "@/lib/perks/queries";
import { usd } from "@/lib/money";
import { formatDate } from "@/lib/time";

export async function generateMetadata({ params }: PageProps<"/s/[storeSlug]">): Promise<Metadata> {
  const { storeSlug } = await params;
  const s = await db.store.findUnique({ where: { slug: storeSlug }, select: { name: true } });
  return { title: s?.name ?? "Store" };
}

function igUrl(handle: string) {
  return `https://instagram.com/${handle.replace(/^@/, "")}`;
}

export default async function StorePage({ params }: PageProps<"/s/[storeSlug]">) {
  const { storeSlug } = await params;
  const data = await getPublicStore(storeSlug);
  if (!data) notFound();
  const { store, visible } = data;
  const user = await getCurrentUser();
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

  return (
    <AppFrame back={{ href: "/perks", label: "Perks" }}>
      <div className="bg-emerald relative h-40 sm:h-52 sm:rounded-t-2xl">
        {cover && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={cover.url} alt="" className="size-full object-cover sm:rounded-t-2xl" />
        )}
      </div>
      <div className="flex flex-col gap-6 px-5 pb-8">
        <div className="flex flex-col gap-3">
          <div className="relative z-10 -mt-10 self-start rounded-3xl bg-white p-1">
            <StoreAvatar store={store} size="lg" />
          </div>
          <div>
            <h1 className="text-2xl font-medium">{store.name}</h1>
            <p className="text-muted text-sm">
              {store.category.name}
              {profile?.area ? ` · ${profile.area}` : ""}
            </p>
          </div>
        </div>
        {profile?.about && <p className="text-[15px] leading-relaxed">{profile.about}</p>}

        <section className="flex flex-col gap-3" aria-label="Perks">
          {perks.length === 0 && (
            <Notice>No perks available here right now. Check back soon.</Notice>
          )}
          {perks.map((perk) => {
            const mine = claimed.get(perk.id);
            return (
              <Card key={perk.id} className="flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-lg font-medium">{perkTitle(perk)}</p>
                    <p className="text-muted mt-0.5 text-sm">
                      {VALID_WHERE_TEXT[perk.validWhere]}
                      {perk.minSpendCents
                        ? ` · minimum spend ${usd(perk.minSpendCents, { compact: true })}`
                        : ""}
                      {perk.endsAt ? ` · until ${formatDate(perk.endsAt)}` : ""}
                    </p>
                  </div>
                  <span className="bg-emerald shrink-0 rounded-xl px-3 py-2 text-sm font-medium text-white">
                    {shortBadge(perk)}
                  </span>
                </div>
                {perk.terms && <p className="text-muted text-sm">{perk.terms}</p>}
                {mine ? (
                  <ButtonLink href={`/me/claimed/${mine.code}`} variant="secondary" full>
                    {mine.status === "ISSUED" ? `Your code: ${mine.code}` : "See your code"}
                  </ButtonLink>
                ) : (
                  <ActionForm action={claimAction} className="flex flex-col gap-3">
                    <input type="hidden" name="perkId" value={perk.id} />
                    <input type="hidden" name="slug" value={store.slug} />
                    <Checkbox
                      name="optIn"
                      label={STORE_CONTACT_WORDING.text(store.name)}
                      hint={`${store.name} gets your name and WhatsApp number to send you offers. You can stop this any time from My Loop.`}
                    />
                    <SubmitButton full pendingText="Getting your code…">
                      {user?.member ? "Claim" : "Join free to claim"}
                    </SubmitButton>
                  </ActionForm>
                )}
              </Card>
            );
          })}
        </section>

        <section className="bg-panel flex flex-col gap-2 rounded-2xl p-5">
          <h2 className="font-medium">How to use your code here</h2>
          <p className="text-muted text-[15px]">{howToUse(store.sellType)}</p>
        </section>

        {gallery.length > 0 && (
          <section className="-mx-5 flex gap-3 overflow-x-auto px-5" aria-label="Photos">
            {gallery.map((g) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={g.id}
                src={g.url}
                alt=""
                className="h-40 w-auto shrink-0 rounded-2xl object-cover"
              />
            ))}
          </section>
        )}

        {profile &&
          (profile.website ||
            profile.instagram ||
            profile.tiktok ||
            profile.address ||
            profile.hours) && (
            <section className="flex flex-col gap-2 text-[15px]">
              <h2 className="font-medium">Find them</h2>
              {profile.website && (
                <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow">
                  {profile.website.replace(/^https?:\/\//, "")}
                </a>
              )}
              {profile.instagram && (
                <a
                  href={igUrl(profile.instagram)}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  Instagram @{profile.instagram.replace(/^@/, "")}
                </a>
              )}
              {profile.tiktok && (
                <a
                  href={`https://tiktok.com/@${profile.tiktok.replace(/^@/, "")}`}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  TikTok @{profile.tiktok.replace(/^@/, "")}
                </a>
              )}
              {profile.address && <p className="text-muted">{profile.address}</p>}
              {profile.hours && <p className="text-muted">{profile.hours}</p>}
            </section>
          )}
        {store.status === "PAUSED" && <Chip tone="amber">Perks paused for now</Chip>}
      </div>
    </AppFrame>
  );
}
