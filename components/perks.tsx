import Link from "next/link";
import type { PerkWithStore } from "@/lib/perks/queries";
import { areaText, perkBadge, VALID_WHERE_TEXT } from "@/lib/perks/format";
import { cx } from "./ui";

type StoreLike = { name: string; photos?: { kind: string; url: string }[] };

/** Store logo (approved LOGO photo) or initials on mint. */
export function StoreAvatar({
  store,
  size = "md",
}: {
  store: StoreLike;
  size?: "sm" | "md" | "lg" | "lg-sq";
}) {
  const logo = store.photos?.find((p) => p.kind === "LOGO");
  const cls =
    size === "lg"
      ? "size-20 text-2xl"
      : size === "lg-sq"
        ? "size-14 text-base rounded-xl"
        : size === "sm"
          ? "size-10 text-sm"
          : "size-12 text-base";
  if (logo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={logo.url}
        alt=""
        className={cx(cls, "border-mint-line shrink-0 rounded-2xl border bg-white object-cover")}
      />
    );
  const initials = initialsOf(store.name);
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

/**
 * Picture at the top of a perk card: the shop's cover photo (or first gallery photo)
 * with its logo in a white badge on the corner. No photo: the logo large on mint.
 * Neither: initials on mint, or mint stripes.
 */
export function StoreCover({
  store,
  className = "h-[150px]",
}: {
  store: StoreLike;
  className?: string;
}) {
  const cover =
    store.photos?.find((p) => p.kind === "COVER") ??
    store.photos?.find((p) => p.kind === "GALLERY");
  const logo = store.photos?.find((p) => p.kind === "LOGO");
  if (cover)
    return (
      <div className={cx("relative w-full shrink-0", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover.url} alt="" className="h-full w-full object-cover" />
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo.url}
            alt={`${store.name} logo`}
            className="absolute bottom-3 left-3 size-12 rounded-xl border-2 border-white bg-white object-cover shadow-sm"
          />
        )}
      </div>
    );
  if (logo)
    return (
      <div className={cx("bg-mint flex w-full shrink-0 items-center justify-center", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logo.url}
          alt={`${store.name} logo`}
          className="border-mint-line size-20 rounded-2xl border bg-white object-cover"
        />
      </div>
    );
  return (
    <div
      className={cx(
        "bg-mint text-emerald flex w-full shrink-0 items-center justify-center text-[30px] font-medium",
        className,
      )}
    >
      {initialsOf(store.name)}
    </div>
  );
}

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

/** Board 4 perk row: logo, store, category • area, dark badge. */
export function PerkCard({ perk, isNew }: { perk: PerkWithStore; isNew?: boolean }) {
  const where =
    areaText(perk.store.profile?.area) ??
    (perk.validWhere === "ONLINE" ? "online" : VALID_WHERE_TEXT[perk.validWhere]);
  return (
    <Link
      href={`/s/${perk.store.slug}`}
      className="border-mint-line text-ink hover:border-emerald hover:text-ink flex items-center gap-3.5 rounded-2xl border bg-white p-3.5 no-underline transition-colors"
    >
      <StoreAvatar store={perk.store} size="lg-sq" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[17px] font-medium">
          <span className="truncate">{perk.store.name}</span>
          {isNew && (
            <span className="bg-lime text-ink shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium">
              New
            </span>
          )}
        </p>
        <p className="text-muted text-[15px] leading-snug">
          {perk.store.category.name} • {where}
        </p>
      </div>
      <span className="bg-ink text-lime max-w-[40%] shrink-0 truncate rounded-md px-2 py-1 text-[15px]">
        {perkBadge(perk)}
      </span>
    </Link>
  );
}
