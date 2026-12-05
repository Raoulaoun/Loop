import Link from "next/link";
import type { PerkWithStore } from "@/lib/perks/queries";
import { perkTitle, shortBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { cx } from "./ui";

type StoreLike = { name: string; photos?: { kind: string; url: string }[] };

/** Store logo (approved LOGO photo) or initials on mint. */
export function StoreAvatar({
  store,
  size = "md",
}: {
  store: StoreLike;
  size?: "sm" | "md" | "lg";
}) {
  const logo = store.photos?.find((p) => p.kind === "LOGO");
  const cls =
    size === "lg" ? "size-20 text-2xl" : size === "sm" ? "size-10 text-sm" : "size-12 text-base";
  if (logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo.url}
        alt=""
        className={cx(cls, "border-mint-line shrink-0 rounded-2xl border bg-white object-cover")}
      />
    );
  const initials = store.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={cx(
        cls,
        "bg-mint text-emerald flex shrink-0 items-center justify-center rounded-2xl font-medium",
      )}
    >
      {initials}
    </span>
  );
}

/** Board 4 perk row: store, badge, title, where. */
export function PerkCard({ perk, isNew }: { perk: PerkWithStore; isNew?: boolean }) {
  return (
    <Link
      href={`/s/${perk.store.slug}`}
      className="border-mint-line text-ink hover:border-emerald hover:text-ink flex items-center gap-4 rounded-2xl border bg-white p-4 no-underline transition-colors"
    >
      <StoreAvatar store={perk.store} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[15px] font-medium">
          <span className="truncate">{perk.store.name}</span>
          {isNew && (
            <span className="bg-lime text-ink rounded-full px-2 py-0.5 text-[11px] font-medium">
              New
            </span>
          )}
        </p>
        <p className="text-muted truncate text-sm">{perkTitle(perk)}</p>
        <p className="text-muted mt-0.5 text-xs">
          {perk.store.category.name} · {VALID_WHERE_TEXT[perk.validWhere]}
          {perk.store.profile?.area ? ` · ${perk.store.profile.area}` : ""}
        </p>
      </div>
      <span className="bg-emerald shrink-0 rounded-xl px-3 py-2 text-sm font-medium text-white">
        {shortBadge(perk)}
      </span>
    </Link>
  );
}
