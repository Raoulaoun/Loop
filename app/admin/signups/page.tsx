import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Chip, cx, Empty, PageTitle, Table } from "@/components/ui";
import { isViewerOnly, requireAdminArea } from "@/lib/auth";
import { formatPhone } from "@/lib/phone";
import { listSignups, type SignupStatus } from "@/lib/stores/signup";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Store sign-ups" };

const FILTERS: { value: SignupStatus | null; label: string }[] = [
  { value: null, label: "All" },
  { value: "unverified", label: "Unverified" },
  { value: "verified", label: "Verified" },
  { value: "live", label: "Live" },
];
const TONE = { unverified: "amber", verified: "blue", live: "green" } as const;

/** Admin · every store sign-up, from "Create my store" on. */
export default async function SignupsPage({ searchParams }: PageProps<"/admin/signups">) {
  // Viewers (read-only) don't get the owners' numbers or the CSV export.
  const viewer = isViewerOnly(await requireAdminArea());
  const sp = await searchParams;
  const status = FILTERS.find((f) => f.value === [sp.status].flat()[0])?.value ?? null;
  const rows = await listSignups(status ?? undefined);
  const q = status ? `?status=${status}` : "";

  return (
    <>
      <PageTitle
        title="Store sign-ups"
        sub="Every store from the moment it taps Create my store. Unverified: the WhatsApp code wasn't entered yet. Verified: setting up or in review. Live: approved. Times are Beirut time."
        action={
          viewer ? undefined : (
            <ButtonLink href={`/admin/signups/export${q}`} variant="secondary" size="sm">
              Export CSV
            </ButtonLink>
          )
        }
      />
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.label}
            href={f.value ? `/admin/signups?status=${f.value}` : "/admin/signups"}
            aria-current={f.value === status ? "page" : undefined}
            className={cx(
              "rounded-full border px-3.5 py-1.5 text-sm no-underline",
              f.value === status
                ? "border-emerald bg-emerald text-white hover:text-white"
                : "border-mint-edge text-ink bg-white",
            )}
          >
            {f.label}
          </Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <Empty>No sign-ups here.</Empty>
      ) : (
        <Table
          head={["Store", "Number", "Category", "Logo", "src", "Created", "Verified", "Status"]}
        >
          {rows.map((r) => (
            <tr key={r.id}>
              <td>
                {r.status === "unverified" && !r.agent ? (
                  <span className="font-medium">{r.name}</span>
                ) : (
                  <Link href={`/admin/stores/${r.id}`} className="font-medium">
                    {r.name}
                  </Link>
                )}
                {r.agent && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    <Chip tone="blue">Created by agent</Chip>
                    {r.agentReview === "qualified" && r.status !== "live" && (
                      <Chip tone="amber">Agent-confirmed, awaiting publish</Chip>
                    )}
                    {r.agentReview === "not_qualified" && (
                      <Chip tone="red">Agent: not qualified</Chip>
                    )}
                  </span>
                )}
                {r.agent && <span className="text-muted block text-xs">{r.agent.dmSource}</span>}
              </td>
              <td className="whitespace-nowrap">
                {viewer && r.phone ? (
                  "Hidden"
                ) : r.phone ? (
                  <a
                    href={`https://wa.me/${r.phone.replace(/\D/g, "")}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {formatPhone(r.phone)}
                  </a>
                ) : (
                  "–"
                )}
              </td>
              <td>{r.category}</td>
              <td>{r.hasLogo ? "Yes" : "No"}</td>
              <td className="text-muted font-mono text-xs">{r.src}</td>
              <td className="whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
              <td className="whitespace-nowrap">
                {r.verifiedAt ? formatDateTime(r.verifiedAt) : "–"}
              </td>
              <td>
                <Chip tone={TONE[r.status]}>
                  {r.status === "unverified"
                    ? r.agent
                      ? "Draft"
                      : "Unverified"
                    : r.status === "live"
                      ? "Live"
                      : "Verified"}
                </Chip>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </>
  );
}
