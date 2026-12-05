import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role } from "@/lib/generated/prisma/client";
import { type CurrentUser, getCurrentUser } from "./session";

export const STORE_COOKIE = "loop_store";

/** Where a user lands after sign-in (spec: admin → store owner → partner → member). */
export function homeFor(user: Pick<CurrentUser, "roles">): string {
  if (user.roles.includes("ADMIN")) return "/admin";
  if (user.roles.includes("STORE_OWNER") || user.roles.includes("STORE_STAFF")) return "/store";
  if (user.roles.includes("PARTNER")) return "/partner";
  if (user.roles.includes("MEMBER")) return "/me";
  return "/join";
}

/** Areas a user can switch between (shown in the account menu). */
export function areasFor(user: Pick<CurrentUser, "roles">): { href: string; label: string }[] {
  const out: { href: string; label: string }[] = [];
  if (user.roles.includes("ADMIN")) out.push({ href: "/admin", label: "Admin" });
  if (user.roles.includes("STORE_OWNER") || user.roles.includes("STORE_STAFF"))
    out.push({ href: "/store", label: "Store panel" });
  if (user.roles.includes("PARTNER")) out.push({ href: "/partner", label: "Partner dashboard" });
  if (user.roles.includes("MEMBER")) out.push({ href: "/me", label: "My Loop" });
  return out;
}

export async function requireUser(next?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/signin${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return user;
}

export async function requireRole(role: Role, next?: string): Promise<CurrentUser> {
  const user = await requireUser(next);
  if (!user.roles.includes(role)) redirect(homeFor(user) === next ? "/" : homeFor(user));
  return user;
}

export const requireAdmin = (next = "/admin") => requireRole("ADMIN", next);
export const requirePartner = (next = "/partner") => requireRole("PARTNER", next);

export async function requireMember(next = "/me") {
  const user = await requireUser(next);
  if (!user.member || !user.roles.includes("MEMBER"))
    redirect(`/join${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return { user, member: user.member };
}

/**
 * The store this user is working on, checked against their StoreUser rows.
 * `ownerOnly` excludes staff (staff can only validate codes).
 */
export async function requireStore(opts: { ownerOnly?: boolean; next?: string } = {}) {
  const user = await requireUser(opts.next ?? "/store");
  const links = user.stores.filter((s) =>
    opts.ownerOnly === false ? true : s.role === "STORE_OWNER",
  );
  if (links.length === 0) redirect(user.stores.length ? "/store/validate" : "/store/signup");
  const jar = await cookies();
  const picked = jar.get(STORE_COOKIE)?.value;
  const link = links.find((s) => s.storeId === picked) ?? links[0];
  return { user, store: link.store, role: link.role, stores: links.map((l) => l.store) };
}

/** Same check for server actions and route handlers: returns null instead of redirecting. */
export async function storeForAction(opts: { ownerOnly?: boolean } = {}) {
  const user = await getCurrentUser();
  if (!user) return null;
  const links = user.stores.filter((s) =>
    opts.ownerOnly === false ? true : s.role === "STORE_OWNER",
  );
  if (links.length === 0) return null;
  const jar = await cookies();
  const picked = jar.get(STORE_COOKIE)?.value;
  const link = links.find((s) => s.storeId === picked) ?? links[0];
  return { user, storeId: link.storeId, role: link.role };
}

export async function adminForAction() {
  const user = await getCurrentUser();
  return user && user.roles.includes("ADMIN") ? user : null;
}
