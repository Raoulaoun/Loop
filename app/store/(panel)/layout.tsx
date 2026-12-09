import { switchStoreAction } from "@/app/actions/store";
import { OnlyOn } from "@/components/nav-link";
import { PanelFrame, StoreBadge } from "@/components/shells";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { getStoreMoney } from "@/lib/ledger";
import { usd } from "@/lib/money";
import { beirutMonthRange } from "@/lib/time";
import { appNow } from "@/lib/clock";
import { StoreLaunch } from "@/components/store-launch";
import { setupSteps } from "@/lib/stores/setup";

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
  // Until the store is approved, every page starts with its progress and checklist.
  const launching = owner && (store.status === "SETTING_UP" || store.status === "IN_REVIEW");
  const steps = launching ? await setupSteps(db, store.id) : null;
  const now = await appNow();
  const { start, end } = beirutMonthRange(now);
  const [money, leadsMonth, leadsTotal] = owner
    ? await Promise.all([
        getStoreMoney(db, store.id, now),
        db.lead.count({ where: { storeId: store.id, createdAt: { gte: start, lt: end } } }),
        db.lead.count({ where: { storeId: store.id } }),
      ])
    : [null, 0, 0];
  const tabs = !owner
    ? [{ href: "/store/validate", label: "Validate" }]
    : setting
      ? [
          { href: "/store/setup", label: "Setup" },
          { href: "/store/page", label: "Profile" },
          { href: "/store/balance", label: "Balance" },
        ]
      : [
          { href: "/store/validate", label: "Validate" },
          { href: "/store/leads", label: "Leads" },
          { href: "/store/balance", label: "Balance" },
          { href: "/store/page", label: "Profile" },
        ];
  return (
    <PanelFrame
      area="Stores"
      nav={nav}
      phone={{
        title: "Loop partner portal",
        chip: store.name,
        tabs,
        head: money && (
          <OnlyOn paths={["/store/validate", "/store"]}>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-ink-2 rounded-xl px-3 py-2.5">
                <p className="text-mint-soft text-[13px]">Balance</p>
                <p className="text-[22px] font-medium">{usd(money.available)}</p>
              </div>
              <div className="bg-ink-2 rounded-xl px-3 py-2.5">
                <p className="text-mint-soft text-[13px]">New leads this month</p>
                <p className="text-[22px] font-medium">
                  {leadsMonth}
                  <span className="text-mint-soft ml-1.5 text-[13px] font-normal">
                    of {leadsTotal} total
                  </span>
                </p>
              </div>
            </div>
          </OnlyOn>
        ),
      }}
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
      {steps && <StoreLaunch status={store.status as "SETTING_UP" | "IN_REVIEW"} steps={steps} />}
      {children}
    </PanelFrame>
  );
}
