import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/actions/auth";
import { areasFor, getCurrentUser } from "@/lib/auth";
import { Logo } from "./logo";
import { SideLink, TabLink } from "./nav-link";
import { buttonClass, cx, StoreStatusChip } from "./ui";

export async function SiteHeader({
  variant = "members",
}: {
  variant?: "members" | "stores" | "earn";
}) {
  const user = await getCurrentUser();
  const links =
    variant === "members"
      ? [
          { href: "/#how", label: "How it works" },
          { href: "/perks", label: "Perks" },
          { href: "/for-stores", label: "For stores" },
        ]
      : [
          { href: "/", label: "For members" },
          variant === "stores"
            ? { href: "/earn", label: "Earn with Loop" }
            : { href: "/for-stores", label: "For stores" },
        ];
  return (
    <header className="border-mint-line sticky top-0 z-20 border-b bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Loop home" className="shrink-0">
          <Logo className="h-8 w-auto" />
        </Link>
        <nav className="hidden items-center gap-6 text-[15px] md:flex" aria-label="Main">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-ink hover:text-emerald no-underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {user ? (
            <Link
              href={areasFor(user)[0]?.href ?? "/join"}
              className={buttonClass("secondary", "sm")}
            >
              {user.member ? "My Loop" : "My account"}
            </Link>
          ) : (
            <Link
              href="/signin"
              className="text-ink hover:text-emerald hidden text-[15px] no-underline sm:inline"
            >
              {variant === "members" ? "Sign in" : "Partner sign in"}
            </Link>
          )}
          {variant === "members" && !user?.member && (
            <Link href="/join" className={buttonClass("primary", "sm")}>
              Get in the Loop
            </Link>
          )}
          {variant === "stores" && (
            <Link href="/store/signup" className={buttonClass("primary", "sm")}>
              Become a partner
            </Link>
          )}
          {variant === "earn" && (
            <Link href="/earn#apply" className={buttonClass("primary", "sm")}>
              Become a partner
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="bg-ink text-mint">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4">
          <Logo tone="onInk" className="h-7 w-auto" />
          <span className="text-mint-soft text-sm">© Loop, Lebanon</span>
        </div>
        <nav className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="Footer">
          {[
            ["/for-stores", "For stores"],
            ["/earn", "Earn with Loop"],
            ["/privacy", "Privacy"],
            ["/terms", "Terms"],
            ["/terms#partners", "Partner terms"],
          ].map(([href, label]) => (
            <Link key={href} href={href} className="text-mint no-underline hover:text-white">
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/** Phone-first frame for member screens (perks, store pages, My Loop). */
export async function AppFrame({
  children,
  tabs = true,
  back,
}: {
  children: ReactNode;
  tabs?: boolean;
  back?: { href: string; label: string };
}) {
  const user = await getCurrentUser();
  const showTabs = tabs && !!user?.member;
  return (
    <div className="bg-panel flex min-h-full flex-1 flex-col">
      <header className="border-mint-line sticky top-0 z-20 border-b bg-white">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
          {back ? (
            <Link href={back.href} className="text-[15px] no-underline">
              ← {back.label}
            </Link>
          ) : (
            <Link href={user?.member ? "/perks" : "/"} aria-label="Loop home">
              <Logo className="h-7 w-auto" />
            </Link>
          )}
          {user ? (
            <AccountMenu user={user} />
          ) : (
            <div className="flex items-center gap-3">
              <Link href="/signin" className="text-sm no-underline">
                Sign in
              </Link>
              <Link href="/join" className={buttonClass("primary", "sm")}>
                Join free
              </Link>
            </div>
          )}
        </div>
      </header>
      <main
        className={cx(
          "sm:border-mint-line mx-auto w-full max-w-2xl flex-1 bg-white sm:my-4 sm:rounded-2xl sm:border",
          showTabs && "pb-16",
        )}
      >
        {children}
      </main>
      {showTabs && (
        <nav
          className="border-mint-line fixed inset-x-0 bottom-0 z-20 border-t bg-white"
          aria-label="Member"
        >
          <div className="mx-auto flex max-w-2xl">
            <TabLink href="/perks">Perks</TabLink>
            <TabLink href="/me">My Loop</TabLink>
          </div>
        </nav>
      )}
    </div>
  );
}

type MenuUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export function AccountMenu({ user, dark }: { user: MenuUser; dark?: boolean }) {
  const areas = areasFor(user);
  return (
    <details className="relative">
      <summary
        className={cx(
          "flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-sm",
          dark ? "text-mint hover:bg-ink-2" : "hover:bg-mint",
        )}
      >
        <span
          className={cx(
            "flex size-7 items-center justify-center rounded-full text-xs font-medium",
            dark ? "bg-ink-2 text-lime" : "bg-mint text-emerald",
          )}
        >
          {(user.name ?? "?").slice(0, 1).toUpperCase()}
        </span>
        <span className="max-w-32 truncate">{user.name ?? "Account"}</span>
      </summary>
      <div className="border-mint-line text-ink absolute right-0 z-30 mt-2 w-56 rounded-2xl border bg-white p-2 shadow-lg">
        {areas.length > 1 && <p className="text-muted px-3 pt-1 pb-2 text-xs">Switch to</p>}
        {areas.map((a) => (
          <Link
            key={a.href}
            href={a.href}
            className="text-ink hover:bg-mint block rounded-lg px-3 py-2 text-sm no-underline"
          >
            {a.label}
          </Link>
        ))}
        <form action={signOutAction}>
          <button className="text-muted hover:bg-mint mt-1 w-full rounded-lg px-3 py-2 text-left text-sm">
            Sign out
          </button>
        </form>
      </div>
    </details>
  );
}

/** Dark sidebar frame (store panel, admin, partner) from the canvas. */
export async function PanelFrame({
  area,
  top,
  nav,
  children,
}: {
  area: string;
  top?: ReactNode;
  nav: { href: string; label: string; exact?: boolean; badge?: number }[];
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  return (
    <div className="bg-panel flex min-h-full flex-1 flex-col lg:flex-row">
      <aside className="bg-ink lg:w-60 lg:shrink-0">
        <div className="px-4 py-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:py-6">
          <div className="flex items-center justify-between gap-3 lg:mb-4 lg:block">
            <Link
              href="/"
              className="flex items-baseline gap-2 px-2 text-xl font-medium text-white no-underline hover:text-white"
            >
              <Logo tone="onInk" className="h-6 w-auto self-center" />
              <span className="text-mint-soft text-[13px] font-normal">{area}</span>
            </Link>
            <div className="lg:hidden">{user && <AccountMenu user={user} dark />}</div>
          </div>
          {top && <div className="mt-3 lg:mt-0 lg:mb-3">{top}</div>}
          <nav
            className="-mx-1 mt-3 flex gap-1 overflow-x-auto pb-1 lg:mx-0 lg:mt-0 lg:flex-col lg:overflow-visible"
            aria-label={area}
          >
            {nav.map((n) => (
              <SideLink key={n.href} href={n.href} exact={n.exact} badge={n.badge}>
                {n.label}
              </SideLink>
            ))}
          </nav>
          <div className="mt-auto hidden pt-4 lg:block">
            {user && <AccountMenu user={user} dark />}
          </div>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-5 py-6 md:px-10 md:py-10">
        <div className="mx-auto flex max-w-6xl flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}

export function StoreBadge({
  name,
  status,
  pauseReason,
}: {
  name: string;
  status: string;
  pauseReason?: string | null;
}) {
  return (
    <div className="bg-ink-2 flex flex-col gap-1.5 rounded-xl p-3">
      <span className="text-[15px] font-medium text-white">{name}</span>
      <span className="self-start">
        {status === "LIVE" ? (
          <span className="bg-lime text-ink rounded-md px-2 py-0.5 text-xs">Live</span>
        ) : (
          <StoreStatusChip status={status} pauseReason={pauseReason} />
        )}
      </span>
    </div>
  );
}
