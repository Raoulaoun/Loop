import { switchStoreAction } from "@/app/actions/store";
import { PanelFrame, StoreBadge } from "@/components/shells";
import { requireStore } from "@/lib/auth";

export default async function StoreLayout({ children }: LayoutProps<"/store">) {
  const { store, role, stores } = await requireStore({ ownerOnly: false });
  const owner = role === "STORE_OWNER";
  const setting = store.status === "SETTING_UP" || store.status === "IN_REVIEW";
  const nav = !owner
    ? [{ href: "/store/validate", label: "Validate a code" }]
    : setting
      ? [
          { href: "/store/setup", label: "Get your store live" },
          { href: "/store/page", label: "Store page" },
          { href: "/store/perks", label: "Perks" },
          { href: "/store/balance", label: "Balance" },
        ]
      : [
          { href: "/store", label: "Overview", exact: true },
          { href: "/store/validate", label: "Validate a code" },
          { href: "/store/leads", label: "Leads" },
          { href: "/store/perks", label: "Perks" },
          { href: "/store/page", label: "Store page" },
          { href: "/store/balance", label: "Balance" },
        ];
  return (
    <PanelFrame
      area="Stores"
      nav={nav}
      top={
        <div className="flex flex-col gap-2">
          <StoreBadge name={store.name} status={store.status} pauseReason={store.pauseReason} />
          {stores.length > 1 && (
            <form action={switchStoreAction} className="flex gap-2">
              <select
                name="storeId"
                defaultValue={store.id}
                className="bg-ink-2 text-mint h-9 min-w-0 flex-1 rounded-lg px-2 text-sm"
                aria-label="Switch store"
              >
                {stores.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <button className="bg-ink-2 text-mint rounded-lg px-3 text-sm hover:text-white">
                Go
              </button>
            </form>
          )}
        </div>
      }
    >
      {children}
    </PanelFrame>
  );
}
