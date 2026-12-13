import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { archiveCampaignAction } from "@/app/actions/links";
import { ActionForm, CopyButton, SubmitButton } from "@/components/forms";
import { Card, Chip, cx, Empty, PageTitle, SectionTitle, Stat, Table } from "@/components/ui";
import type { LinkKind } from "@/lib/generated/prisma/client";
import { linkDaily, linkStats, periodOf } from "@/lib/links";
import { KIND_LABEL, PERIODS, pctText } from "@/lib/links/format";
import { usd } from "@/lib/money";

export const metadata: Metadata = { title: "Link" };

const KINDS: LinkKind[] = ["CAMPAIGN", "PARTNER", "MEMBER", "SHOP"];

/** Admin · one link: totals for the period and clicks and sign-ups per day. */
export default async function LinkPage({
  params,
  searchParams,
}: PageProps<"/admin/links/[kind]/[ref]">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const { kind: rawKind, ref: rawRef } = await params;
  const kind = KINDS.find((k) => k.toLowerCase() === rawKind);
  if (!kind) notFound();
  const ref = decodeURIComponent(rawRef);
  const sp = await searchParams;
  const d = [sp.days].flat()[0];
  const days = PERIODS.some((p) => String(p.days) === d) ? Number(d) : 30;
  const period = periodOf(days);
  const [row] = await linkStats(period, { kind, ref });
  const [ever] = row ? [row] : await linkStats(periodOf(0), { kind, ref });
  const info = row ?? ever;
  if (!info) notFound();
  const daily = (await linkDaily(kind, ref, period)).reverse();
  const here = `/admin/links/${rawKind}/${encodeURIComponent(ref)}`;

  return (
    <>
      <p className="text-sm">
        <Link href={`/admin/links${days !== 30 ? `?days=${days}` : ""}`}>← All links</Link>
      </p>
      <PageTitle
        title={info.owner}
        sub={`${KIND_LABEL[kind]}${info.channel ? ` · ${info.channel}` : ""}${info.target ? ` · opens ${info.target}` : ""}`}
      />
      <Card className="flex flex-wrap items-center gap-3">
        <code className="min-w-0 flex-1 truncate text-sm">{info.url}</code>
        {info.archived ? (
          <Chip tone="grey">Stopped</Chip>
        ) : (
          <>
            <CopyButton text={info.url} />
            {kind === "CAMPAIGN" && (
              <ActionForm action={archiveCampaignAction}>
                <input type="hidden" name="slug" value={ref} />
                <SubmitButton variant="danger" size="sm">
                  Stop link
                </SubmitButton>
              </ActionForm>
            )}
          </>
        )}
      </Card>

      <div className="flex flex-wrap gap-2">
        {PERIODS.map((p) => (
          <Link
            key={p.days}
            href={p.days === 30 ? here : `${here}?days=${p.days}`}
            className={cx(
              "rounded-full border px-3.5 py-1.5 text-sm no-underline",
              p.days === days
                ? "border-emerald bg-emerald text-white hover:text-white"
                : "border-mint-edge text-ink bg-white",
            )}
          >
            {p.label}
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Clicks"
          value={row?.clicks ?? 0}
          sub={`${row?.visitors ?? 0} unique visitor${row?.visitors === 1 ? "" : "s"}`}
        />
        <Stat
          label="Sign-ups"
          value={row?.signups ?? 0}
          sub={`${pctText(row?.conversion ?? null)} of visitors joined`}
        />
        <Stat label="Active" value={row?.active ?? 0} sub="claimed a perk" />
        <Stat
          label="Revenue"
          value={usd(row?.revenueCents ?? 0)}
          sub={`${row?.paidLeads ?? 0} paid leads`}
        />
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>By day</SectionTitle>
        {daily.length === 0 ? (
          <Empty>No clicks or sign-ups in this period.</Empty>
        ) : (
          <Table head={["Day", "Clicks", "Unique visitors", "Sign-ups"]}>
            {daily.map((r) => (
              <tr key={r.day}>
                <td>
                  {new Date(`${r.day}T12:00:00Z`).toLocaleDateString("en-GB", {
                    weekday: "short",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                    timeZone: "UTC",
                  })}
                </td>
                <td>{r.clicks}</td>
                <td>{r.visitors}</td>
                <td>{r.signups}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>
    </>
  );
}
