import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import Link from "next/link";
import { createApiKeyAction, createCampaignAction, revokeApiKeyAction } from "@/app/actions/links";
import { ActionForm, CopyButton, FieldError, SubmitButton } from "@/components/forms";
import { FormResultCopy } from "@/components/links";
import {
  Card,
  Chip,
  cx,
  Empty,
  Field,
  Input,
  PageTitle,
  SectionTitle,
  Select,
  Stat,
  Table,
} from "@/components/ui";
import { db } from "@/lib/db";
import { CAMPAIGN_TARGETS, type LinkRow, linkStats, periodOf } from "@/lib/links";
import { usd } from "@/lib/money";
import { KIND_LABEL, PERIODS, pctText } from "@/lib/links/format";
import { formatDate, formatDateTime } from "@/lib/time";

export const metadata: Metadata = { title: "Links" };

const KINDS = ["CAMPAIGN", "PARTNER", "SHOP", "MEMBER"] as const;
const SORTS = {
  signups: "Sign-ups",
  clicks: "Clicks",
  visitors: "Visitors",
  conversion: "Conversion",
  paidLeads: "Paid leads",
  revenueCents: "Revenue",
} as const;
type Sort = keyof typeof SORTS;

const TARGET_LABEL: Record<(typeof CAMPAIGN_TARGETS)[number], string> = {
  "/": "Home page",
  "/perks": "All perks",
  "/join": "Join form",
  "/for-stores": "For stores",
  "/earn": "Earn with Loop",
};

/** Admin · Links: clicks and results for every shareable link, campaign links and API keys. */
export default async function LinksPage({ searchParams }: PageProps<"/admin/links">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const one = (k: string) => [sp[k]].flat()[0];
  const days = PERIODS.some((p) => String(p.days) === one("days")) ? Number(one("days")) : 30;
  const kind = KINDS.find((k) => k === one("kind"));
  const sort: Sort = (Object.keys(SORTS) as Sort[]).find((s) => s === one("sort")) ?? "signups";
  const href = (o: { days?: number; kind?: string | null; sort?: string }) => {
    const q = new URLSearchParams();
    const d = o.days ?? days;
    if (d !== 30) q.set("days", String(d));
    const k = o.kind === undefined ? kind : o.kind;
    if (k) q.set("kind", k);
    const s = o.sort ?? sort;
    if (s !== "signups") q.set("sort", s);
    const str = q.toString();
    return `/admin/links${str ? `?${str}` : ""}`;
  };

  const now = new Date();
  const all = await linkStats(periodOf(days, now));
  const rows = (kind ? all.filter((r) => r.kind === kind) : all).sort(
    (a, b) => (b[sort] ?? -1) - (a[sort] ?? -1) || b.signups - a.signups,
  );
  const sum = (f: (r: LinkRow) => number) => rows.reduce((a, r) => a + f(r), 0);
  const visitors = sum((r) => r.visitors);
  const signups = sum((r) => r.signups);
  const converted = sum((r) => r.converted);

  const [stores, keys] = await Promise.all([
    db.store.findMany({
      where: { demo: false, status: { in: ["LIVE", "PAUSED"] } },
      select: { slug: true, name: true },
      orderBy: { name: "asc" },
    }),
    db.apiKey.findMany({ orderBy: { createdAt: "desc" } }),
  ]);
  const agentCalls = await db.agentCall.findMany({ orderBy: { createdAt: "desc" }, take: 50 });
  const base = process.env.APP_URL ?? "";

  return (
    <>
      <PageTitle
        title="Links"
        sub="Clicks and results for every link Loop hands out. Clicks count from Dec 9, 2026; link previews and repeat visits within 30 minutes are left out. Sign-ups are members who joined in the period through the link or its code; conversion is the share of visitors who clicked and then joined on the same device; revenue is what those sign-ups have brought to date, after refunds."
      />

      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <FilterLink key={p.days} href={href({ days: p.days })} on={p.days === days}>
            {p.label}
          </FilterLink>
        ))}
        <span className="bg-mint-line mx-2 h-6 w-px" />
        <FilterLink href={href({ kind: null })} on={!kind}>
          All links
        </FilterLink>
        {KINDS.map((k) => (
          <FilterLink key={k} href={href({ kind: k })} on={kind === k}>
            {KIND_LABEL[k]}s
          </FilterLink>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Clicks" value={sum((r) => r.clicks).toLocaleString("en-US")} />
        <Stat label="Unique visitors" value={visitors.toLocaleString("en-US")} />
        <Stat label="Sign-ups" value={signups.toLocaleString("en-US")} />
        <Stat
          label="Conversion"
          value={pctText(visitors ? converted / visitors : null)}
          sub="visitors who then joined"
        />
        <Stat
          label="Revenue"
          value={usd(sum((r) => r.revenueCents))}
          sub={`${sum((r) => r.paidLeads)} paid leads`}
        />
      </div>

      <section className="flex flex-col gap-3">
        <SectionTitle>Performance</SectionTitle>
        {rows.length === 0 ? (
          <Empty>No clicks or sign-ups through links in this period.</Empty>
        ) : (
          <Table
            head={[
              "Link",
              ...(Object.keys(SORTS) as Sort[]).map((s) => (
                <Link
                  key={s}
                  href={href({ sort: s })}
                  className={cx("no-underline", s === sort ? "text-ink font-medium" : "text-muted")}
                >
                  {SORTS[s]}
                  {s === sort ? " ↓" : ""}
                </Link>
              )),
              "Active",
            ]}
          >
            {rows.map((r) => (
              <tr key={`${r.kind}:${r.ref}`}>
                <td>
                  <Link
                    href={`/admin/links/${r.kind.toLowerCase()}/${encodeURIComponent(r.ref)}${days !== 30 ? `?days=${days}` : ""}`}
                    className="font-medium"
                  >
                    {r.owner}
                  </Link>{" "}
                  {r.archived && <Chip tone="grey">Stopped</Chip>}
                  <br />
                  <span className="text-muted text-xs">
                    {KIND_LABEL[r.kind]}
                    {r.channel ? ` · ${r.channel}` : ""} · {r.url.replace(/^https?:\/\//, "")}
                  </span>
                </td>
                <td>{r.signups}</td>
                <td>{r.clicks}</td>
                <td>{r.visitors}</td>
                <td>{pctText(r.conversion)}</td>
                <td>{r.paidLeads}</td>
                <td>{usd(r.revenueCents)}</td>
                <td>{r.active}</td>
              </tr>
            ))}
          </Table>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>New campaign link</SectionTitle>
        <Card>
          <ActionForm
            action={createCampaignAction}
            resetOnSuccess
            className="grid items-start gap-4 sm:grid-cols-2"
          >
            <Field label="Name" htmlFor="c-name" hint="What it's for, e.g. Instagram story Dec 9">
              <Input id="c-name" name="name" maxLength={80} required />
              <FieldError name="name" />
            </Field>
            <Field
              label="Link"
              htmlFor="c-slug"
              optional
              hint={`${base.replace(/^https?:\/\//, "")}/go/… · made from the name if empty`}
            >
              <Input id="c-slug" name="slug" maxLength={40} placeholder="insta-dec-9" />
            </Field>
            <Field label="Channel" htmlFor="c-channel" optional>
              <Input
                id="c-channel"
                name="channel"
                list="channels"
                maxLength={30}
                placeholder="instagram"
              />
              <datalist id="channels">
                {["instagram", "tiktok", "facebook", "whatsapp", "flyer", "event"].map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </Field>
            <Field label="Opens" htmlFor="c-target">
              <Select id="c-target" name="target" defaultValue="/">
                {CAMPAIGN_TARGETS.map((t) => (
                  <option key={t} value={t}>
                    {TARGET_LABEL[t]}
                  </option>
                ))}
                {stores.length > 0 && (
                  <optgroup label="A store page">
                    {stores.map((s) => (
                      <option key={s.slug} value={`/s/${s.slug}`}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
            </Field>
            <div className="flex flex-col gap-3 sm:col-span-2">
              <FormResultCopy field="url" />
              <div>
                <SubmitButton>Make link</SubmitButton>
              </div>
            </div>
          </ActionForm>
        </Card>
      </section>

      <section className="flex flex-col gap-3">
        <SectionTitle>API access (Grok and agents)</SectionTitle>
        <Card className="flex flex-col gap-4 text-[15px]">
          <p>
            A key lets a bot make campaign links and read their results through the API at{" "}
            <code>{base}/api/v1</code>. It sees campaign links in full and only totals for partner,
            member and shop links: no names or phone numbers. Give each bot its own key and revoke
            it if it leaks.
          </p>
          <p>
            An <strong>Agent API</strong> key opens <code>{base}/api/agent</code> instead: agents
            create stores from a store&apos;s DM as drafts, record store reviews and make promoter
            codes. They can&apos;t publish a store or see members. The two kinds don&apos;t open
            each other&apos;s API, and the stats key opens neither.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <CopyButton text={grokBrief(base)} label="Copy instructions for Grok" />
            <a href="/api/v1" target="_blank" rel="noreferrer" className="text-sm">
              See the API description
            </a>
          </div>
          <ActionForm action={createApiKeyAction} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="New key for" htmlFor="k-name">
                <Input
                  id="k-name"
                  name="name"
                  defaultValue="Grok"
                  maxLength={60}
                  className="w-56"
                />
              </Field>
              <Field label="Opens" htmlFor="k-scope">
                <Select id="k-scope" name="scope" defaultValue="links" className="w-56">
                  <option value="links">Links API (/api/v1)</option>
                  <option value="agent">Agent API (/api/agent)</option>
                </Select>
              </Field>
              <SubmitButton variant="secondary">Make key</SubmitButton>
            </div>
            <FormResultCopy field="key" />
          </ActionForm>
          {keys.length > 0 && (
            <Table head={["Key", "Opens", "Made", "Last used", ""]}>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td>
                    <span className="font-medium">{k.name}</span>{" "}
                    <code className="text-muted text-xs">{k.prefix}…</code>{" "}
                    {k.revokedAt && <Chip tone="grey">Revoked</Chip>}
                  </td>
                  <td>{k.scope === "agent" ? "Agent API" : "Links API"}</td>
                  <td>{formatDate(k.createdAt, now)}</td>
                  <td>{k.lastUsedAt ? formatDate(k.lastUsedAt, now) : "Never"}</td>
                  <td className="text-right">
                    {!k.revokedAt && (
                      <ActionForm action={revokeApiKeyAction} showOk={false}>
                        <input type="hidden" name="id" value={k.id} />
                        <SubmitButton variant="danger" size="sm">
                          Revoke
                        </SubmitButton>
                      </ActionForm>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
        <Card className="flex flex-col gap-3">
          <SectionTitle>Agent API log</SectionTitle>
          {agentCalls.length === 0 ? (
            <p className="text-muted text-sm">No agent calls yet.</p>
          ) : (
            <Table head={["When", "Agent", "Call", "Outcome", "What"]}>
              {agentCalls.map((c) => (
                <tr key={c.id}>
                  <td className="whitespace-nowrap">{formatDateTime(c.createdAt)}</td>
                  <td>{c.agent}</td>
                  <td className="font-mono text-xs">
                    {c.method} {c.path.replace("/api/agent", "")}
                  </td>
                  <td>
                    <Chip
                      tone={
                        c.outcome === "created"
                          ? "green"
                          : c.outcome === "rejected" || c.outcome === "rate_limited"
                            ? "red"
                            : "grey"
                      }
                    >
                      {c.outcome}
                    </Chip>
                    {c.reason && <span className="text-muted block text-xs">{c.reason}</span>}
                  </td>
                  <td className="text-xs">
                    {c.target?.startsWith("store:") ? (
                      <Link href={`/admin/stores/${c.target.slice(6)}`}>store</Link>
                    ) : c.target?.startsWith("partner:") ? (
                      <Link href="/admin/partners">promoter</Link>
                    ) : (
                      "–"
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </section>
    </>
  );
}

function FilterLink({
  href,
  on,
  children,
}: {
  href: string;
  on: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={cx(
        "rounded-full border px-3.5 py-1.5 text-sm no-underline",
        on
          ? "border-emerald bg-emerald text-white hover:text-white"
          : "border-mint-edge text-ink bg-white",
      )}
    >
      {children}
    </Link>
  );
}

/** Text to paste into Grok's instructions, with the key added by hand. */
function grokBrief(base: string) {
  return `You manage Loop's social pages. Loop (${base}) is a free discount membership in Lebanon.

Every link you post must be a Loop campaign link, so we can see what works. Use the Loop links API:
- Base URL: ${base}/api/v1  (GET it for the full description)
- Header on every call: Authorization: Bearer <LOOP_API_KEY>

Make one link per post, story, ad or bio placement:
  POST ${base}/api/v1/campaigns
  {"name": "Instagram story Dec 9 - Christmas free perks", "channel": "instagram", "opens": "/perks"}
  → returns "url" (e.g. ${base}/go/instagram-story-dec-9-christmas-free-perks). Post that url.
  "opens" can be /, /perks, /join, /for-stores, /earn or a store page /s/<store-slug>.

Check results and optimise:
  GET ${base}/api/v1/campaigns?days=7         all your links: clicks, unique_visitors, signups, conversion_rate, paid_leads, revenue_usd
  GET ${base}/api/v1/campaigns/<slug>?days=30  one link per day
  GET ${base}/api/v1/summary?days=30           your campaigns compared with partners, member invites and shops
  POST ${base}/api/v1/campaigns/<slug>/archive stop a link you no longer use

Judge posts by signups and conversion_rate first, clicks second. Do more of what brings sign-ups.`;
}
