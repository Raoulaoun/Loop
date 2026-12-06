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
