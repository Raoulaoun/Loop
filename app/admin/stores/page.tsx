import { requireAdminArea } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { cx, Empty, PageTitle, StoreStatusChip, Table } from "@/components/ui";
import { db } from "@/lib/db";
import type { StoreStatus } from "@/lib/generated/prisma/client";
import { storeMoney } from "@/lib/ledger";
import { usd } from "@/lib/money";
import { beirutMonthRange, formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Stores" };

const FILTERS: { value: StoreStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "LIVE", label: "Live" },
  { value: "PAUSED", label: "Paused" },
  { value: "IN_REVIEW", label: "In review" },
  { value: "SETTING_UP", label: "Setting up" },
  { value: "SUSPENDED", label: "Suspended" },
];

/** Board L · Stores. */
export default async function StoresPage({ searchParams }: PageProps<"/admin/stores">) {
  await requireAdminArea();
  const sp = await searchParams;
  const status = ([sp.status].flat()[0] ?? "") as StoreStatus | "";
  const q = ([sp.q].flat()[0] ?? "").trim();
  const now = new Date();
  const { start } = beirutMonthRange(now);
  const stores = await db.store.findMany({
    where: {
      ...(status ? { status } : { status: { not: "UNVERIFIED" } }),
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
    include: {
      category: true,
      introducer: { select: { displayName: true } },
      intake: { select: { agent: true } },
      _count: { select: { leads: { where: { createdAt: { gte: start } } } } },
    },
    orderBy: { createdAt: "desc" },
  });
  const money = await storeMoney(
    db,
    stores.map((s) => s.id),
    now,
  );

  return (
    <>
      <PageTitle title="Stores" sub={`${stores.length} shown`} />
      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value || "all"}
            href={f.value ? `/admin/stores?status=${f.value}` : "/admin/stores"}
            className={cx(
              "flex min-h-9 items-center rounded-full border px-3.5 text-sm no-underline",
              status === f.value
                ? "border-emerald bg-emerald text-white hover:text-white"
                : "border-mint-edge text-ink bg-white",
            )}
          >
            {f.label}
          </Link>
        ))}
        <form className="ml-auto flex gap-2" action="/admin/stores">
          {status && <input type="hidden" name="status" value={status} />}
          <input
            name="q"
            defaultValue={q}
            placeholder="Search by name"
            className="border-mint-edge h-9 rounded-lg border px-3 text-sm"
            aria-label="Search stores"
          />
        </form>
      </div>
      {stores.length === 0 ? (
        <Empty>No stores.</Empty>
      ) : (
        <Table
          head={[
            "Store",
            "Status",
            "Category",
            "Price",
            "Balance",
            "Leads this month",
            "Introducer",
            "Joined",
          ]}
        >
          {stores.map((s) => {
            const m = money.get(s.id);
            return (
              <tr key={s.id}>
                <td>
                  <Link href={`/admin/stores/${s.id}`} className="font-medium">
                    {s.name}
                  </Link>
                  {s.intake && <span className="text-muted block text-xs">Created by agent</span>}
                </td>
                <td>
                  <StoreStatusChip status={s.status} pauseReason={s.pauseReason} />
                </td>
                <td className="text-muted">{s.category.name}</td>
                <td>{usd(s.leadPriceCents)}</td>
                <td>{usd(m?.available ?? 0)}</td>
                <td>{s._count.leads}</td>
                <td className="text-muted">{s.introducer?.displayName ?? "–"}</td>
                <td className="text-muted">{formatDate(s.createdAt, now)}</td>
              </tr>
            );
          })}
        </Table>
      )}
    </>
  );
}
