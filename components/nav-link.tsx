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

/** Bottom tab for the member app. */
export function TabLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const active = path === href || path.startsWith(href + "/");
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cx(
        "flex flex-1 items-center justify-center py-3.5 text-sm no-underline",
        active ? "text-emerald font-medium" : "text-muted",
      )}
    >
      {children}
    </Link>
  );
}
