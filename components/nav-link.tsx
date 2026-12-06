"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cx } from "./ui";

/** Sidebar link with the canvas active state (ink-2 background, lime text). */
export function SideLink({
  href,
  children,
  exact,
  badge,
}: {
  href: string;
  children: ReactNode;
  exact?: boolean;
  badge?: number;
}) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex items-center justify-between gap-2 rounded-[10px] px-3 py-2.5 text-[15px] whitespace-nowrap no-underline",
        active
          ? "bg-ink-2 text-lime hover:text-lime font-medium"
          : "text-mint hover:bg-ink-2 hover:text-white",
      )}
    >
      <span>{children}</span>
      {badge ? (
        <span className="bg-lime text-ink rounded-md px-1.5 text-xs font-medium">{badge}</span>
      ) : null}
    </Link>
  );
}

const TAB_ICONS = {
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
};

/** Bottom tab for the member app, icon over label (board 4). */
export function TabLink({
  href,
  children,
  icon,
}: {
  href: string;
  children: ReactNode;
  icon?: keyof typeof TAB_ICONS;
}) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex flex-1 flex-col items-center justify-center gap-1 py-3 text-[15px] no-underline",
        active ? "text-emerald hover:text-emerald font-medium" : "text-muted hover:text-ink",
      )}
    >
      {icon && (
        <svg
          viewBox="0 0 24 24"
          className="size-6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          {TAB_ICONS[icon]}
        </svg>
      )}
      {children}
    </Link>
  );
}

/** Bottom tab in the store and partner panels on a phone (board 8). */
export function PanelTab({
  href,
  children,
  exact,
}: {
  href: string;
  children: ReactNode;
  exact?: boolean;
}) {
  const path = usePathname();
  const active = exact ? path === href : path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex flex-1 items-center justify-center py-4 text-[15px] no-underline",
        active ? "text-emerald hover:text-emerald font-medium" : "text-muted hover:text-ink",
      )}
    >
      {children}
    </Link>
  );
}

/** Renders its children only on the given paths (a panel header shown on one page). */
export function OnlyOn({ paths, children }: { paths: string[]; children: ReactNode }) {
  const path = usePathname();
  return paths.includes(path) ? <>{children}</> : null;
}
