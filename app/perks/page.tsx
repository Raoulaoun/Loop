import type { Metadata } from "next";
import Link from "next/link";
import { PerkCard } from "@/components/perks";
import { Logo } from "@/components/logo";
import { claimAction } from "@/app/actions/member";
import { AutoSubmitSelect } from "@/components/auto-submit";
import { ActionForm, SubmitButton } from "@/components/forms";
import { AccountMenu, AppFrame, SiteFooter, SiteHeader } from "@/components/shells";
import { buttonClass, ButtonLink, cx, Empty, inputClass } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { STORE_CONTACT_WORDING } from "@/lib/claims/claim";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { areaText, howToUse, perkBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import {
  categoriesWithPerks,
  listVisiblePerks,
  newThisWeek,
  type PerkWithStore,
} from "@/lib/perks/queries";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Perks" };

const one = (v: string | string[] | undefined) => [v].flat()[0] || undefined;

export default async function PerksPage({ searchParams }: PageProps<"/perks">) {
  const sp = await searchParams;
  const c = one(sp.c);
  const q = one(sp.q)?.trim().slice(0, 60);
  const sort = SORTS.some((x) => x.value === one(sp.sort)) ? one(sp.sort)! : "new";
  const user = await getCurrentUser();
  const demo = user?.demo ?? false;
  const [categories, all] = await Promise.all([
    categoriesWithPerks(demo),
    listVisiblePerks({ demo }),
  ]);
  const claimedCounts = new Map(
    (
      await db.claim.groupBy({
        by: ["perkId"],
        where: { perkId: { in: all.map((p) => p.id) } },
        _count: { _all: true },
      })
    ).map((r) => [r.perkId, r._count._all]),
  );
  const perks = sortPerks(
    filterPerks(
      all.filter((p) => !c || p.store.category.id === c),
      q,
    ),
    sort,
    claimedCounts,
  );
  const fresh = newThisWeek(all);
  const firstName = user?.name?.split(" ")[0];
  const hero = (
    <div className="bg-emerald px-6 pt-5 pb-7 text-white">
      <div className="flex items-center justify-between gap-3">
        <Link href={user?.member ? "/perks" : "/"} aria-label="Loop home">
          <Logo tone="onEmerald" className="h-9 w-auto" />
        </Link>
        <div className="flex items-center gap-2">
          {fresh > 0 && (
            <span className="bg-lime text-ink rounded-lg px-2.5 py-1 text-[15px]">
              {fresh} new this week
            </span>
          )}
          {user ? (
            <span className="text-ink rounded-xl bg-white">
              <AccountMenu user={user} />
            </span>
          ) : (
            <Link href="/signin" className="text-[15px] text-white no-underline hover:text-white">
              Sign in
            </Link>
          )}
        </div>
      </div>
      <h1 className="mt-6 text-[30px] leading-tight font-medium">
        {user?.member ? `Hi ${firstName}, you're in the Loop.` : "Perks at Lebanese stores."}
      </h1>
    </div>
  );
  const desktop = (
    <DesktopPerks
      user={user}
      all={all}
      perks={perks}
      categories={categories}
      counts={claimedCounts}
      c={c}
      q={q}
      sort={sort}
      selectedId={one(sp.p)}
    />
  );
  return (
    <>
      <div className="hidden lg:flex lg:min-h-full lg:flex-1 lg:flex-col">{desktop}</div>
      <div className="flex min-h-full flex-1 flex-col lg:hidden">
        <AppFrame header={hero} tint>
          <div className="flex flex-col gap-4 px-6 py-5">
            {categories.length > 1 && (
              <nav className="-mx-6 flex gap-2 overflow-x-auto px-6 pb-1" aria-label="Categories">
                {[{ id: "", name: "All" }, ...categories].map((cat) => {
                  const active = (c ?? "") === cat.id;
                  return (
                    <Link
                      key={cat.id || "all"}
                      href={cat.id ? `/perks?c=${cat.id}` : "/perks"}
                      aria-current={active ? "page" : undefined}
                      className={cx(
                        "flex min-h-11 shrink-0 items-center rounded-full border px-4 text-[15px] no-underline",
                        active
                          ? "border-emerald bg-emerald text-white hover:text-white"
                          : "border-mint-edge text-ink hover:text-emerald bg-white",
                      )}
                    >
                      {cat.name}
                    </Link>
                  );
                })}
              </nav>
            )}
            {perks.length ? (
              <div className="flex flex-col gap-3">
                {perks.map((p) => (
                  <PerkCard key={p.id} perk={p} isNew={newThisWeek([p]) > 0} />
                ))}
              </div>
            ) : (
              <Empty>No perks here right now. Check back soon.</Empty>
            )}
            {!user?.member && (
              <div className="bg-emerald rounded-2xl p-5 text-white">
                <p className="font-medium">Claim any of these for free</p>
                <p className="text-mint mt-1 text-sm">
                  Join with your WhatsApp number to get your codes.
                </p>
                <Link
                  href="/join?next=/perks"
                  className="bg-lime text-ink hover:text-ink mt-3 inline-flex min-h-10 items-center rounded-xl px-4 text-sm font-medium no-underline"
                >
                  Get in the Loop
                </Link>
              </div>
            )}
          </div>
        </AppFrame>
      </div>
    </>
  );
}

// ─── Desktop: "Perks this week" grid with the chosen perk beside it ───────────

const SORTS = [
  { value: "new", label: "Newest" },
  { value: "ending", label: "Ending soon" },
  { value: "popular", label: "Most claimed" },
];

function filterPerks(perks: PerkWithStore[], q?: string) {
  if (!q) return perks;
  const needle = q.toLowerCase();
  return perks.filter((p) =>
    [p.store.name, p.store.category.name, p.title, p.value, p.store.profile?.area]
      .filter(Boolean)
      .some((t) => t!.toLowerCase().includes(needle)),
  );
}

function sortPerks(perks: PerkWithStore[], sort: string, counts: Map<string, number>) {
  const list = [...perks];
  if (sort === "ending")
    list.sort((a, b) => (a.endsAt?.getTime() ?? Infinity) - (b.endsAt?.getTime() ?? Infinity));
  if (sort === "popular") list.sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0));
  return list;
}

/** The line under the store: the store's own title, else minimum spend, else where it works. */
function perkLine(p: PerkWithStore) {
  if (p.title) return p.title;
  if (p.minSpendCents) return `Orders over ${usd(p.minSpendCents, { compact: true })}`;
  return VALID_WHERE_TEXT[p.validWhere];
}

function where(p: PerkWithStore) {
  return (
    areaText(p.store.profile?.area) ?? (p.store.sellType === "PHYSICAL" ? "In store" : "Online")
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

type User = Awaited<ReturnType<typeof getCurrentUser>>;

async function DesktopPerks({
  user,
  all,
  perks,
  categories,
  counts,
  c,
  q,
  sort,
  selectedId,
}: {
  user: User;
  all: PerkWithStore[];
  perks: PerkWithStore[];
  categories: { id: string; name: string }[];
  counts: Map<string, number>;
  c?: string;
  q?: string;
  sort: string;
  selectedId?: string;
}) {
  const now = new Date();
  const href = (o: { c?: string; p?: string }) => {
    const u = new URLSearchParams();
    const cat = "c" in o ? o.c : c;
    if (cat) u.set("c", cat);
    if (q) u.set("q", q);
    if (sort !== "new") u.set("sort", sort);
    if (o.p) u.set("p", o.p);
    const s = u.toString();
    return s ? `/perks?${s}` : "/perks";
  };
  const selected = perks.find((p) => p.id === selectedId) ?? perks[0];
  const stores = new Set(all.map((p) => p.store.id)).size;
  const mine =
    selected && user?.member
      ? await db.claim.findUnique({
          where: { memberId_perkId: { memberId: user.member.id, perkId: selected.id } },
          select: { code: true, status: true },
        })
      : null;
  const here = selected ? href({ p: selected.id }) : "/perks";

  return (
    <>
      <SiteHeader active="/perks" />
      <main className="bg-panel flex-1">
        <div className="mx-auto w-full max-w-[1240px] px-5 pt-10 pb-16">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h1 className="text-[44px] leading-tight font-medium">Perks this week</h1>
              <p className="text-muted mt-1 text-[17px]">
                {all.length} {all.length === 1 ? "perk" : "perks"} at {stores} Lebanese{" "}
                {stores === 1 ? "store" : "stores"}. New ones every week.
              </p>
            </div>
            <form action="/perks" className="flex gap-2" role="search">
              {c && <input type="hidden" name="c" value={c} />}
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder="Search a store or item"
                aria-label="Search a store or item"
                className={cx(inputClass, "w-64 bg-white")}
              />
              <AutoSubmitSelect
                name="sort"
                defaultValue={sort}
                aria-label="Sort"
                className={cx(inputClass, "w-40 bg-white")}
              >
                {SORTS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </AutoSubmitSelect>
            </form>
          </div>

          {!user?.member && (
            <div className="bg-emerald mt-5 flex items-center gap-4 rounded-[22px] px-5 py-4 text-white">
              <span className="bg-lime text-ink flex size-11 shrink-0 items-center justify-center rounded-xl">
                <LockIcon className="size-5" />
              </span>
              <div className="flex-1">
                <p className="text-[17px] font-medium">
                  Browse everything. Codes unlock when you join.
                </p>
                <p className="text-mint text-sm">Free, takes a minute, confirmed on WhatsApp.</p>
              </div>
              <Link
                href={`/join?next=${encodeURIComponent(here)}`}
                className={cx(buttonClass("lime", "md"), "px-5 text-[17px]")}
              >
                Join free
              </Link>
            </div>
          )}

          {categories.length > 1 && (
            <nav className="mt-5 flex flex-wrap gap-2" aria-label="Categories">
              {[{ id: "", name: "All" }, ...categories].map((cat) => {
                const on = (c ?? "") === cat.id;
                return (
                  <Link
                    key={cat.id || "all"}
                    href={href({ c: cat.id || undefined })}
                    aria-current={on ? "page" : undefined}
                    className={cx(
                      "flex min-h-11 items-center rounded-full border px-4 text-[15px] no-underline",
                      on
                        ? "border-emerald bg-emerald text-white hover:text-white"
                        : "border-mint-edge text-ink hover:text-emerald bg-white",
                    )}
                  >
                    {cat.name}
                  </Link>
                );
              })}
            </nav>
          )}

          {perks.length === 0 ? (
            <div className="mt-6">
              <Empty>
                {q ? `Nothing matches “${q}”.` : "No perks here right now."}{" "}
                <Link href="/perks">See all perks</Link>
              </Empty>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-[1fr_340px] items-start gap-6">
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-3">
                {perks.map((p) => {
                  const cover =
                    p.store.photos.find((x) => x.kind === "COVER") ??
                    p.store.photos.find((x) => x.kind === "GALLERY");
                  const on = p.id === selected?.id;
                  return (
                    <article
                      key={p.id}
                      className={cx(
                        "flex flex-col overflow-hidden rounded-[18px] border bg-white",
                        on ? "border-emerald border-2" : "border-mint-line",
                      )}
                    >
                      {cover ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={cover.url} alt="" className="h-[150px] w-full object-cover" />
                      ) : (
                        <div className="bg-mint text-emerald flex h-[150px] items-center justify-center text-[30px] font-medium">
                          {initials(p.store.name)}
                        </div>
                      )}
                      <div className="flex flex-1 flex-col p-4">
                        <div className="flex items-start justify-between gap-2">
                          <h2 className="text-[17px] leading-snug font-medium">{p.store.name}</h2>
                          <span className="bg-ink text-lime max-w-[55%] shrink-0 truncate rounded-md px-2 py-0.5 text-[13px]">
                            {perkBadge(p)}
                          </span>
                        </div>
                        <p className="text-muted mt-1.5 text-[15px]">
                          {p.store.category.name} • {where(p)}
                        </p>
                        <p className="mt-1.5 text-[15px]">{perkLine(p)}</p>
                        <p className="text-muted mt-1.5 text-[13px]">
                          {[
                            p.endsAt && `Ends ${formatDate(p.endsAt, now)}`,
                            `${counts.get(p.id) ?? 0} claimed`,
                          ]
                            .filter(Boolean)
                            .join(" • ")}
                        </p>
                        <Link
                          href={`${href({ p: p.id })}#perk`}
                          scroll={false}
                          aria-current={on ? "true" : undefined}
                          className={cx(buttonClass("secondary", "md", true), "mt-auto")}
                          style={{ marginTop: "1rem" }}
                        >
                          See perk
                        </Link>
                      </div>
                    </article>
                  );
                })}
              </div>
              {selected && (
                <PerkPanel perk={selected} user={user} mine={mine} here={here} now={now} />
              )}
            </div>
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

function PerkPanel({
  perk,
  user,
  mine,
  here,
  now,
}: {
  perk: PerkWithStore;
  user: User;
  mine: { code: string; status: string } | null;
  here: string;
  now: Date;
}) {
  const store = perk.store;
  const how = howToUse(store.sellType);
  return (
    <aside
      id="perk"
      aria-label={`${store.name} perk`}
      className="border-mint-line sticky top-24 scroll-mt-24 overflow-hidden rounded-[22px] border bg-white"
    >
      <div className="bg-ink px-5 py-5 text-white">
        <p className="text-mint-soft text-[13px]">
          {store.name} • {where(perk)}
        </p>
        <p className="text-lime mt-1.5 text-[32px] leading-tight font-medium">{perkBadge(perk)}</p>
        {perkLine(perk) !== perkBadge(perk) && <p className="mt-1 text-[16px]">{perkLine(perk)}</p>}
      </div>
      <div className="flex flex-col gap-3 p-5 text-[15px]">
        {perk.terms && <p className="text-muted">{perk.terms}</p>}
        <p className="text-muted">
          {perk.endsAt ? `Ends ${formatDate(perk.endsAt, now)} • code` : "Code"} valid{" "}
          {perk.codeValidDays} days after you claim • one per member
        </p>
        <p className="text-muted">
          How to use: {how.charAt(0).toLowerCase() + how.slice(1).replace(/\.$/, "")}
        </p>

        {mine ? (
          <ButtonLink href={`/me/claimed/${mine.code}`} variant="secondary" full className="mt-2">
            {mine.status === "ISSUED"
              ? `Your code: ${mine.code}`
              : mine.status === "USED"
                ? `Used • ${mine.code}`
                : mine.status === "EXPIRED"
                  ? `Expired • ${mine.code}`
                  : "See your code"}
          </ButtonLink>
        ) : user?.member ? (
          <ActionForm action={claimAction} className="mt-2 flex flex-col gap-4">
            <input type="hidden" name="perkId" value={perk.id} />
            <input type="hidden" name="slug" value={store.slug} />
            <input type="hidden" name="back" value={here} />
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                name="optIn"
                defaultChecked={user?.member?.storeId === store.id}
                className="accent-emerald mt-0.5 size-[22px] shrink-0"
              />
              <span className="leading-snug">
                <span className="font-medium">{STORE_CONTACT_WORDING.text(store.name)}</span>
                <br />
                <span className="text-muted">
                  Name and WhatsApp number, max 2 messages a month. Stop anytime.
                </span>
              </span>
            </label>
            <SubmitButton full size="lg" pendingText="Getting your code…">
              Claim my code
            </SubmitButton>
          </ActionForm>
        ) : (
          <>
            <div className="border-mint-edge mt-2 flex flex-col items-center rounded-2xl border border-dashed px-4 py-4 text-center">
              <p className="text-muted text-[13px]">Your code</p>
              <p className="mt-1 flex items-center gap-2 text-[24px] font-medium tracking-[0.08em] text-[#9FD8C4]">
                <LockIcon className="size-5" />
                LOOP-••••
              </p>
              <p className="text-muted mt-1 text-[13px]">
                Join Loop to unlock your own one-time code
              </p>
            </div>
            <ButtonLink href={`/join?next=${encodeURIComponent(here)}`} full size="lg">
              Join free to get your code
            </ButtonLink>
            <p className="text-muted text-center text-sm">
              Already a member?{" "}
              <Link href={`/signin?next=${encodeURIComponent(here)}`} className="underline">
                Sign in
              </Link>
              . You&apos;ll come straight back to this perk.
            </p>
          </>
        )}
        <Link
          href={`/s/${store.slug}`}
          className="mt-1 text-center text-sm underline underline-offset-2"
        >
          See {store.name}&apos;s page
        </Link>
      </div>
    </aside>
  );
}

function LockIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden
    >
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}
