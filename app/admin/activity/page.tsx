import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { Chip, cx, Empty, PageTitle, SectionTitle, Stat, Table } from "@/components/ui";
import { AUDIT_AREAS, auditPage, systemHealth, type JobHealth } from "@/lib/admin/activity";
import { formatPhone } from "@/lib/phone";
import { formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Activity" };

const JOB_STATE: Record<
  JobHealth["state"],
  { tone: "green" | "amber" | "red" | "grey"; label: string }
> = {
  ok: { tone: "green", label: "OK" },
  late: { tone: "amber", label: "Late" },
  failing: { tone: "red", label: "Failing" },
  never: { tone: "grey", label: "Not run yet" },
};

/** Milestone 10 · audit log review and system health. */
export default async function ActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const first = (v: string | string[] | undefined) => [v].flat()[0] ?? "";
  const area = (AUDIT_AREAS as readonly string[]).includes(first(sp.area)) ? first(sp.area) : "";
  const q = first(sp.q).trim();
  const beforeRaw = first(sp.before);
  const before =
    beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : undefined;
  const now = new Date();
  const [health, audit] = await Promise.all([
    systemHealth(now),
    auditPage({ area: area || undefined, q: q || undefined, before }),
  ]);
  const href = (params: Record<string, string>) => {
    const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
    return `/admin/activity${s.size ? `?${s}` : ""}`;
  };
  const problems = health.jobs.filter((j) => j.state === "late" || j.state === "failing").length;

  return (
    <>
      <PageTitle title="Activity" sub="System health and every admin write, newest first." />

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Server errors, last 24 hours" value={health.errors24h} />
        <Stat label="WhatsApp sends failed, last 24 hours" value={health.failedMessages24h} />
        <Stat
          label="Scheduled jobs"
          value={problems ? `${problems} need a look` : "All OK"}
          sub="Run hourly by the Railway cron service"
        />
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>Scheduled jobs</SectionTitle>
        <Table head={["Job", "State", "Last run", "Last failure"]}>
          {health.jobs.map((j) => (
            <tr key={j.name}>
              <td className="font-mono text-[13px]">{j.name}</td>
              <td>
                <Chip tone={JOB_STATE[j.state].tone}>{JOB_STATE[j.state].label}</Chip>
              </td>
              <td className="text-muted">{j.lastRunAt ? formatDateTime(j.lastRunAt) : "–"}</td>
              <td className="text-muted">
                {j.lastFailedAt ? `${formatDateTime(j.lastFailedAt)}: ${j.lastError ?? ""}` : "–"}
              </td>
            </tr>
          ))}
        </Table>
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Recent server errors</SectionTitle>
        {health.recentErrors.length === 0 ? (
          <Empty>No server errors.</Empty>
        ) : (
          <Table head={["When", "Where", "Error"]}>
            {health.recentErrors.map((e) => (
              <tr key={e.id}>
                <td className="text-muted whitespace-nowrap">{formatDateTime(e.createdAt)}</td>
                <td className="font-mono text-[13px]">
                  {e.method} {e.path}
                </td>
                <td className="max-w-md break-words">
                  {e.message}
                  {e.digest && <span className="text-muted"> · digest {e.digest}</span>}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Failed WhatsApp sends</SectionTitle>
        {health.failedMessages.length === 0 ? (
          <Empty>No failed sends.</Empty>
        ) : (
          <Table head={["When", "To", "Message"]}>
            {health.failedMessages.map((m) => (
              <tr key={m.id}>
                <td className="text-muted whitespace-nowrap">{formatDateTime(m.createdAt)}</td>
                <td>{m.toPhone.startsWith("+") ? formatPhone(m.toPhone) : "Deleted member"}</td>
                <td className="font-mono text-[13px]">{m.template}</td>
              </tr>
            ))}
          </Table>
        )}
        <p className="text-muted text-sm">
          The reason for each failure is in the web service&apos;s logs on Railway (search for
          &ldquo;send failed&rdquo;).
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>Audit log</SectionTitle>
        <div className="flex flex-wrap items-center gap-2">
          {["", ...AUDIT_AREAS].map((a) => (
            <Link
              key={a || "all"}
              href={href({ area: a, q })}
              className={cx(
                "flex min-h-9 items-center rounded-full border px-3.5 text-sm no-underline",
                area === a
                  ? "border-emerald bg-emerald text-white hover:text-white"
                  : "border-mint-edge text-ink bg-white",
              )}
            >
              {a || "All"}
            </Link>
          ))}
          <form className="ml-auto flex gap-2" action="/admin/activity">
            {area && <input type="hidden" name="area" value={area} />}
            <input
              name="q"
              defaultValue={q}
              placeholder="Target, e.g. store:…"
              className="border-mint-edge h-9 rounded-lg border px-3 text-sm"
              aria-label="Search by target"
            />
          </form>
        </div>
        {audit.rows.length === 0 ? (
          <Empty>Nothing logged{area || q ? " for this filter" : " yet"}.</Empty>
        ) : (
          <Table head={["When", "Who", "Action", "Target", "Details"]}>
            {audit.rows.map((r) => (
              <tr key={r.id}>
                <td className="text-muted whitespace-nowrap">{formatDateTime(r.createdAt)}</td>
                <td className="whitespace-nowrap">
                  {r.actor
                    ? (r.actor.name ??
                      (r.actor.phone.startsWith("+") ? formatPhone(r.actor.phone) : "Deleted"))
                    : r.actorId
                      ? "Unknown"
                      : "System"}
                </td>
                <td className="font-mono text-[13px] whitespace-nowrap">{r.action}</td>
                <td className="font-mono text-[13px]">
                  <Link href={href({ area, q: r.target })}>{r.target}</Link>
                </td>
                <td className="text-muted max-w-sm font-mono text-[12px] break-all">
                  {r.data ? JSON.stringify(r.data).slice(0, 300) : ""}
                </td>
              </tr>
            ))}
          </Table>
        )}
        {audit.nextBefore && (
          <Link
            className="self-start text-sm"
            href={href({ area, q, before: audit.nextBefore.toISOString() })}
          >
            Older entries →
          </Link>
        )}
      </section>
    </>
  );
}
