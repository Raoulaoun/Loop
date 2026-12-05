import type { Metadata } from "next";
import Link from "next/link";
import { PerkCard } from "@/components/perks";
import { AppFrame } from "@/components/shells";
import { cx, Empty } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { greeting } from "@/lib/time";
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
  return (
    <AppFrame>
      <div className="flex flex-col gap-5 p-5">
        <div>
          <p className="text-muted text-sm">
            {user?.member ? `${greeting()}, ${firstName}` : "Loop perks"}
          </p>
          <h1 className="text-2xl font-medium">What&apos;s on today</h1>
          {fresh > 0 && <p className="text-emerald mt-1 text-sm">{fresh} new this week</p>}
        </div>
        {categories.length > 1 && (
          <nav className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1" aria-label="Categories">
            {[{ id: "", name: "All" }, ...categories].map((cat) => {
              const active = (c ?? "") === cat.id;
              return (
                <Link
                  key={cat.id || "all"}
                  href={cat.id ? `/perks?c=${cat.id}` : "/perks"}
                  aria-current={active ? "page" : undefined}
                  className={cx(
                    "flex min-h-10 shrink-0 items-center rounded-full border px-4 text-sm no-underline",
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
