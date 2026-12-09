import { PanelFrame } from "@/components/shells";
import { adminQueues } from "@/lib/admin/counts";
import { requireAdmin } from "@/lib/auth";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin();
  const q = await adminQueues();
  return (
    <PanelFrame
      area="Admin"
      nav={[
        { href: "/admin", label: "Overview", exact: true },
        { href: "/admin/review", label: "Review queue", badge: q.review },
        { href: "/admin/payments", label: "Payments", badge: q.payments },
        { href: "/admin/flags", label: "Flagged leads", badge: q.flags },
        { href: "/admin/stores", label: "Stores" },
        { href: "/admin/signups", label: "Store sign-ups" },
        { href: "/admin/members", label: "Members" },
        { href: "/admin/partners", label: "Partners", badge: q.applications },
        { href: "/admin/links", label: "Links" },
        { href: "/admin/activity", label: "Activity" },
        { href: "/admin/settings", label: "Settings" },
      ]}
    >
      {children}
    </PanelFrame>
  );
}
