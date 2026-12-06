import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/app/actions/auth";
import { areasFor, getCurrentUser } from "@/lib/auth";
import { Logo } from "./logo";
import { PanelTab, SideLink, TabLink } from "./nav-link";
import { buttonClass, cx, StoreStatusChip } from "./ui";

type SiteVariant = "members" | "stores" | "earn";

/** Public site header from the Claude Design pages: white (members, earn) or ink (stores). */
export async function SiteHeader({
  variant = "members",
  active,
}: {
  variant?: SiteVariant;
  active?: string;
}) {
  const user = await getCurrentUser();
  const dark = variant === "stores";
  const links =
    variant === "members"
      ? [
          { href: "/#how", label: "How it works" },
          { href: "/perks", label: "Perks" },
          { href: "/for-stores", label: "For stores" },
        ]
      : variant === "stores"
        ? [
            { href: "/", label: "For members" },
            { href: "/for-stores#pricing", label: "Pricing" },
          ]
        : [
            { href: "/", label: "For members" },
            { href: "/for-stores", label: "For stores" },
          ];
  const signIn = variant === "members" ? "Sign in" : "Partner sign in";
  const cta =
    variant === "members"
      ? user?.member
        ? null
        : { href: "/join", label: "Get in the Loop" }
      : {
          href: variant === "stores" ? "/for-stores#apply" : "/earn#apply",
          label: "Become a partner",
        };
  const linkCls = dark
    ? "text-mint hover:text-white no-underline"
    : "text-ink hover:text-emerald no-underline";
  return (
    <header
      className={cx(
        "sticky top-0 z-20 border-b",
        dark ? "bg-ink border-white/10" : "border-mint-line bg-white/95 backdrop-blur",
      )}
    >
      <div className="mx-auto flex h-[76px] max-w-[1240px] items-center justify-between gap-4 px-5">
        <Link href="/" aria-label="Loop home" className="shrink-0">
          <Logo tone={dark ? "onInk" : "onWhite"} className="h-[42px] w-auto" />
        </Link>
        <nav className="flex items-center gap-6 text-[15px]" aria-label="Main">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={active === l.href ? "page" : undefined}
              className={cx(
                active === l.href
                  ? "text-emerald hover:text-emerald font-medium no-underline"
                  : linkCls,
                "hidden md:inline",
              )}
            >
              {l.label}
            </Link>
          ))}
          {user ? (
            <Link
              href={areasFor(user)[0]?.href ?? "/join"}
              className={cx(linkCls, "hidden sm:inline")}
            >
              {user.member ? "My Loop" : "My account"}
            </Link>
          ) : (
            <Link href="/signin" className={cx(linkCls, "hidden sm:inline")}>
              {signIn}
            </Link>
          )}
          {cta && (
            <Link
              href={cta.href}
              className={cx(buttonClass(dark ? "lime" : "primary", "md"), "px-[18px]")}
            >
              {cta.label}
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}

/** Public site footer: white on member and partner pages, ink on the stores page. */
export function SiteFooter({ variant = "members" }: { variant?: SiteVariant }) {
  const dark = variant === "stores";
  const contact = process.env.CONTACT_URL;
  const links = [
    ...(variant === "members"
      ? [
          ["/for-stores", "For stores"],
          ["/earn", "Earn with Loop"],
        ]
      : []),
    ...(variant === "earn" ? [["/terms#partners", "Partner terms"]] : []),
    ["/privacy", "Privacy"],
    variant === "stores" ? ["/terms#partners", "Partner terms"] : ["/terms", "Terms"],
    ...(contact ? [[contact, "Contact"]] : []),
  ].filter((l, i, all) => all.findIndex((x) => x[0] === l[0]) === i);
  return (
    <footer
      className={cx("border-t", dark ? "bg-ink border-white/10" : "border-mint-line bg-white")}
    >
      <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-5 py-8 text-sm md:flex-row md:items-center md:justify-between">
        <span className={dark ? "text-mint-soft" : "text-muted"}>
          © {new Date().getFullYear()} Loop • Lebanon
        </span>
        <nav className="flex flex-wrap items-center gap-x-1.5 gap-y-1" aria-label="Footer">
          {links.map(([href, label], i) => (
            <span key={href} className={cx("flex gap-1.5", dark ? "text-mint-soft" : "text-muted")}>
              {i > 0 && <span aria-hidden>•</span>}
              <Link
                href={href}
                className={cx(
                  "no-underline",
                  dark ? "text-mint-soft hover:text-white" : "text-muted hover:text-emerald",
                )}
              >
                {label}
              </Link>
            </span>
          ))}
        </nav>
      </div>
    </footer>
  );
}

/**
 * Phone-first frame for member screens (boards 4–7). `header` replaces the white top bar
 * (the perks hero, a store cover), or `false` drops it (My Loop). Tabs show for members.
 */
export async function AppFrame({
  children,
  tabs = true,
  back,
  header,
  tint,
}: {
  children: ReactNode;
  tabs?: boolean;
  back?: { href: string; label: string };
  header?: ReactNode | false;
  tint?: boolean;
}) {
  const user = await getCurrentUser();
  const showTabs = tabs && !!user?.member;
  return (
    <div className="sm:bg-panel flex min-h-full flex-1 flex-col bg-white">
      {header === undefined && (
        <header className="border-mint-line sticky top-0 z-20 border-b bg-white">
          <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
            {back ? (
              <Link href={back.href} className="text-[15px] no-underline">
                ← {back.label}
              </Link>
            ) : (
              <Link href={user?.member ? "/perks" : "/"} aria-label="Loop home">
                <Logo className="h-8 w-auto" />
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
      )}
      <main
        className={cx(
          "sm:border-mint-line mx-auto w-full max-w-2xl flex-1 overflow-hidden sm:my-4 sm:rounded-2xl sm:border",
          tint ? "bg-panel" : "bg-white",
          showTabs && "pb-20 sm:pb-0",
        )}
      >
        {header || null}
        {children}
      </main>
      {showTabs && (
        <nav
          className="border-mint-line fixed inset-x-0 bottom-0 z-20 border-t bg-white sm:static sm:mx-auto sm:mb-6 sm:w-full sm:max-w-2xl sm:rounded-2xl sm:border"
          aria-label="Member"
        >
          <div className="mx-auto flex max-w-2xl">
            <TabLink href="/perks" icon="tag">
              Perks
            </TabLink>
            <TabLink href="/me" icon="card">
              My Loop
            </TabLink>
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

type NavItem = { href: string; label: string; exact?: boolean; badge?: number };

/**
 * Dark sidebar frame (store panel, admin, partner) from the canvas. On a phone, panels
 * that pass `phone` get the design's dark header (boards 8, 9, partner dashboard) and a
 * bottom tab bar; the rest of the nav sits under "More".
 */
export async function PanelFrame({
  area,
  top,
  nav,
  children,
  phone,
}: {
  area: string;
  top?: ReactNode;
  nav: NavItem[];
  children: ReactNode;
  phone?: { title: string; chip?: string; head?: ReactNode; tabs?: NavItem[] };
}) {
  const user = await getCurrentUser();
  const tabs = phone?.tabs ?? [];
  const more = nav.filter((n) => !tabs.some((t) => t.href === n.href));
  return (
    <div className="bg-panel flex min-h-full flex-1 flex-col lg:flex-row">
      {phone && (
        <div className="bg-ink px-6 pt-5 pb-6 text-white lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <span className="text-mint text-[15px]">{phone.title}</span>
            {phone.chip && (
              <span className="bg-lime text-ink max-w-[55%] truncate rounded-lg px-2.5 py-1 text-[15px]">
                {phone.chip}
              </span>
            )}
          </div>
          {phone.head && <div className="mt-4">{phone.head}</div>}
        </div>
      )}
      <aside className={cx("bg-ink lg:w-60 lg:shrink-0", phone && "hidden lg:block")}>
        <div className="px-4 py-4 lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:py-6">
          <div className="flex items-center justify-between gap-3 lg:mb-4 lg:block">
            <Link
              href="/"
              className="flex items-baseline gap-2 px-2 text-xl font-medium text-white no-underline hover:text-white"
            >
              <Logo tone="onInk" className="h-7 w-auto self-center" />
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
      <main
        className={cx(
          "min-w-0 flex-1 px-5 py-6 md:px-10 md:py-10",
          phone && "bg-white pb-24 lg:bg-transparent lg:pb-10",
        )}
      >
        <div className="mx-auto flex max-w-6xl flex-col gap-6">{children}</div>
      </main>
      {phone && tabs.length > 0 && (
        <nav
          className="border-mint-line fixed inset-x-0 bottom-0 z-20 flex border-t bg-white lg:hidden"
          aria-label={`${area} tabs`}
        >
          {tabs.map((t) => (
            <PanelTab key={t.href} href={t.href} exact={t.exact}>
              {t.label}
            </PanelTab>
          ))}
          {(more.length > 0 || user) && (
            <details className="relative flex flex-1">
              <summary className="text-muted flex flex-1 cursor-pointer list-none items-center justify-center py-4 text-[15px]">
                More
              </summary>
              <div className="border-mint-line absolute right-2 bottom-full mb-2 w-56 rounded-2xl border bg-white p-2 shadow-lg">
                {more.map((n) => (
                  <Link
                    key={n.href}
                    href={n.href}
                    className="text-ink hover:bg-mint block rounded-lg px-3 py-2 text-sm no-underline"
                  >
                    {n.label}
                  </Link>
                ))}
                {user &&
                  areasFor(user)
                    .filter((x) => !nav.some((n) => n.href === x.href))
                    .map((x) => (
                      <Link
                        key={x.href}
                        href={x.href}
                        className="text-muted hover:bg-mint block rounded-lg px-3 py-2 text-sm no-underline"
                      >
                        {x.label}
                      </Link>
                    ))}
                <form action={signOutAction}>
                  <button className="text-muted hover:bg-mint mt-1 w-full rounded-lg px-3 py-2 text-left text-sm">
                    Sign out
                  </button>
                </form>
              </div>
            </details>
          )}
        </nav>
      )}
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
