import Link from "next/link";
import type { PerkWithStore } from "@/lib/perks/queries";
import { perkTitle, shortBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { cx } from "./ui";

type StoreLike = { name: string; photos?: { kind: string; url: string }[] };

/** Store logo (approved LOGO photo) or initials on mint. */
export function StoreAvatar({ store, size = "md" }: { store: StoreLike; size?: "sm" | "md" | "lg" }) {
  const logo = store.photos?.find((p) => p.kind === "LOGO");
  const cls = size === "lg" ? "size-20 text-2xl" : size === "sm" ? "size-10 text-sm" : "size-12 text-base";
  if (logo)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logo.url} alt="" className={cx(cls, "shrink-0 rounded-2xl border border-mint-line bg-white object-cover")} />;
  const initials = store.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return <span className={cx(cls, "flex shrink-0 items-center justify-center rounded-2xl bg-mint font-medium text-emerald")}>{initials}</span>;
}

/** Board 4 perk row: store, badge, title, where. */
export function PerkCard({ perk, isNew }: { perk: PerkWithStore; isNew?: boolean }) {
  return (
    <Link
      href={`/s/${perk.store.slug}`}
      className="flex items-center gap-4 rounded-2xl border border-mint-line bg-white p-4 text-ink no-underline transition-colors hover:border-emerald hover:text-ink"
    >
      <StoreAvatar store={perk.store} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[15px] font-medium">
          <span className="truncate">{perk.store.name}</span>
          {isNew && <span className="rounded-full bg-lime px-2 py-0.5 text-[11px] font-medium text-ink">New</span>}
        </p>
        <p className="truncate text-sm text-muted">{perkTitle(perk)}</p>
        <p className="mt-0.5 text-xs text-muted">
          {perk.store.category.name} · {VALID_WHERE_TEXT[perk.validWhere]}
          {perk.store.profile?.area ? ` · ${perk.store.profile.area}` : ""}
        </p>
      </div>
      <span className="shrink-0 rounded-xl bg-emerald px-3 py-2 text-sm font-medium text-white">{shortBadge(perk)}</span>
    </Link>
  );
}
