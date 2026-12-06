import type { Metadata } from "next";
import Link from "next/link";
import { PerkCard } from "@/components/perks";
import { Logo } from "@/components/logo";
import { AccountMenu, AppFrame } from "@/components/shells";
import { cx, Empty } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { categoriesWithPerks, listVisiblePerks, newThisWeek } from "@/lib/perks/queries";

export const metadata: Metadata = { title: "Perks" };

export default async function PerksPage({ searchParams }: PageProps<"/perks">) {
  const c = [(await searchParams).c].flat()[0];
  const [user, categories, perks] = await Promise.all([
    getCurrentUser(),
    categoriesWithPerks(),
    listVisiblePerks({ categoryId: c }),
  ]);
  const fresh = newThisWeek(perks);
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
  return (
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
  );
}
