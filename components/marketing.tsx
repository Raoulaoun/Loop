import Link from "next/link";
import type { ReactNode } from "react";
import type { PerkWithStore } from "@/lib/perks/queries";
import { areaText, perkBadge } from "@/lib/perks/format";
import { cx } from "./ui";

// Building blocks for the public pages, from the Claude Design exports
// (Landing page, For stores, Earn with Loop): 1200px content, Rubik, 28px photo radius.

export const WRAP = "mx-auto w-full max-w-[1240px] px-5";

/** Small rounded pill above a hero title. */
export function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
  return (
    <span
      className={cx(
        "inline-block rounded-full px-3 py-1 text-sm",
        dark ? "bg-ink-2 text-mint-soft" : "bg-mint text-emerald-deep",
      )}
    >
      {children}
    </span>
  );
}

export function H1({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h1
      className={cx(
        "text-[40px] leading-[1.06] font-medium tracking-[-0.01em] md:text-[56px] lg:text-[64px]",
        className,
      )}
    >
      {children}
    </h1>
  );
}

export function H2({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <h2 className={cx("text-[32px] leading-tight font-medium md:text-[44px]", className)}>
      {children}
    </h2>
  );
}

/** A design photo, cropped with object-fit: cover. */
export function Photo({
  src,
  className,
  position,
}: {
  src: string;
  className?: string;
  position?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={cx("w-full object-cover", className)}
      style={position ? { objectPosition: position } : undefined}
    />
  );
}

const ICONS = {
  tag: (
    <>
      <path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z" />
      <circle cx="8" cy="8" r="1.5" />
    </>
  ),
  card: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2" />
      <path d="M3 10h18" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  page: (
    <>
      <rect x="4" y="3" width="16" height="18" rx="2" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6" />
    </>
  ),
  door: (
    <>
      <path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18" />
      <circle cx="15" cy="12" r="1" />
    </>
  ),
  chart: <path d="M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6" />,
} as const;

/** Emerald rounded square with a line icon (feature rows). */
export function FeatureIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <span className="bg-emerald flex size-12 shrink-0 items-center justify-center rounded-xl">
      <svg
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="#E3F5EF"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {ICONS[name]}
      </svg>
    </span>
  );
}

/** Numbered step card on an emerald band; `lime` for the last step. */
export function StepCard({
  n,
  title,
  body,
  lime,
}: {
  n: ReactNode;
  title: string;
  body: string;
  lime?: boolean;
}) {
  return (
    <div className={cx("rounded-[22px] p-7", lime ? "bg-lime text-ink" : "bg-white")}>
      <p className={cx("text-[40px] leading-none font-medium", lime ? "text-ink" : "text-emerald")}>
        {n}
      </p>
      <h3 className="mt-5 text-xl font-medium">{title}</h3>
      <p className={cx("mt-3 text-[15px] leading-relaxed", lime ? "text-ink" : "text-muted")}>
        {body}
      </p>
    </div>
  );
}

/** "Perks this week" card: cover photo (or striped mint), store, category · area, badge. */
export function PerkTile({ perk }: { perk: PerkWithStore }) {
  const cover =
    perk.store.photos?.find((p) => p.kind === "COVER") ??
    perk.store.photos?.find((p) => p.kind === "GALLERY");
  const where =
    areaText(perk.store.profile?.area) ?? (perk.validWhere === "ONLINE" ? "online" : null);
  return (
    <Link
      href={`/s/${perk.store.slug}`}
      className="border-mint-line text-ink hover:border-emerald hover:text-ink flex flex-col overflow-hidden rounded-2xl border bg-white no-underline transition-colors"
    >
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={cover.url} alt="" className="h-[150px] w-full object-cover" />
      ) : (
        <div
          className="h-[150px] w-full"
          style={{
            background: "repeating-linear-gradient(135deg, #E3F5EF 0 22px, #D5EEE5 22px 44px)",
          }}
        />
      )}
      <div className="flex flex-1 flex-col items-start p-4">
        <p className="w-full truncate font-medium">{perk.store.name}</p>
        <p className="text-muted mt-1 text-sm">
          {perk.store.category.name}
          {where ? ` • ${where}` : ""}
        </p>
        <span className="bg-ink text-lime mt-3 max-w-full truncate rounded-md px-2 py-0.5 text-sm">
          {perkBadge(perk)}
        </span>
      </div>
    </Link>
  );
}

export function Faq({ items }: { items: { q: string; a: ReactNode }[] }) {
  return (
    <div className="divide-mint-line border-mint-line flex flex-col divide-y border-b">
      {items.map((i) => (
        <details key={i.q} className="group py-5">
          <summary className="flex cursor-pointer list-none items-center gap-3 text-lg font-medium">
            <span className="text-ink text-xs transition-transform group-open:rotate-90">▶</span>
            {i.q}
          </summary>
          <div className="text-muted mt-3 pl-6 text-[15px] leading-relaxed">{i.a}</div>
        </details>
      ))}
    </div>
  );
}
