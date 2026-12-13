import { cleanSrc } from "@/lib/members/source";
import { requireAdmin } from "@/lib/auth";
import type { Metadata } from "next";
import { blockAction, deleteMemberAction } from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import Link from "next/link";
import {
  Card,
  Chip,
  Empty,
  Input,
  Notice,
  PageTitle,
  SectionTitle,
  Stat,
  Table,
} from "@/components/ui";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { formatPhone } from "@/lib/phone";
import { beirutMonthRange, formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "Members" };

const SOURCE: Record<string, string> = {
  PARTNER: "Partner",
  MEMBER_REFERRAL: "Friend",
  STORE_INVITE: "Store",
  CONTENT: "Loop content",
  NONE: "Direct",
};

/** Board N · Members. */
export default async function MembersPage({ searchParams }: PageProps<"/admin/members">) {
  await requireAdmin(); // not open to viewers (lib/auth/guards.ts)
  const sp = await searchParams;
  const q = ([sp.q].flat()[0] ?? "").trim();
  // ?src=ig_bio: only members who signed up with that tag (lib/members/source.ts).
  const srcFilter =
    cleanSrc([sp.src].flat()[0]) ?? ([sp.src].flat()[0] === "unknown" ? "unknown" : null);
  const now = new Date();
  const { start } = beirutMonthRange(now);
  const digits = q.replace(/\D/g, "");
  const search: Prisma.MemberWhereInput = q
    ? {
        OR: [
          { user: { name: { contains: q, mode: "insensitive" } } },
          { inviteCode: { equals: q.toUpperCase() } },
          ...(digits.length >= 4
            ? [
                { user: { phone: { contains: digits } } },
                { memberNo: { contains: digits.slice(0, 8) } },
              ]
            : []),
        ],
      }
    : {};
  const where: Prisma.MemberWhereInput = srcFilter ? { AND: [search, { src: srcFilter }] } : search;
  const [members, total, month, bySource, bySrc] = await Promise.all([
    db.member.findMany({
      where,
      include: {
        user: true,
        partner: { select: { displayName: true } },
        _count: { select: { claims: true, leads: true, referrals: true } },
      },
      orderBy: { joinedAt: "desc" },
      take: 50,
    }),
    db.member.count({ where: { user: { deletedAt: null } } }),
    db.member.count({ where: { joinedAt: { gte: start } } }),
    db.member.groupBy({ by: ["sourceType"], _count: true }),
    db.member.groupBy({
      by: ["src"],
      where: { user: { deletedAt: null } },
      _count: true,
      orderBy: { _count: { src: "desc" } },
    }),
  ]);

  return (
    <>
      <PageTitle
        title="Members"
        sub="Personal data: open a member only when you need to. Exports and deletions are logged."
      />
      {[sp.deleted].flat()[0] && <Notice tone="ok">Member deleted and anonymised.</Notice>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          dark
          label="Members"
          value={total.toLocaleString("en-US")}
          sub={`+${month} this month`}
        />
        {bySource
          .sort((a, b) => b._count - a._count)
          .slice(0, 3)
          .map((s) => (
            <Stat
              key={s.sourceType}
              label={`From ${SOURCE[s.sourceType].toLowerCase()}`}
              value={s._count.toLocaleString("en-US")}
            />
          ))}
      </div>
      <Card className="flex flex-col gap-3">
        <SectionTitle>Sign-ups by src</SectionTitle>
        <p className="text-muted text-sm">
          The <code>?src=</code> tag on the link they joined from (kept from their first visit). Tap
          one to list those members.
        </p>
        <div className="flex flex-wrap gap-2">
          {srcFilter && (
            <Link href="/admin/members" className="rounded-full border px-3 py-1 text-sm">
              All
            </Link>
          )}
          {bySrc.map((r) => (
            <Link
              key={r.src}
              href={`/admin/members?src=${encodeURIComponent(r.src)}`}
              aria-current={r.src === srcFilter ? "page" : undefined}
              className={
                r.src === srcFilter
                  ? "border-emerald bg-emerald rounded-full border px-3 py-1 text-sm text-white no-underline hover:text-white"
                  : "border-mint-edge text-ink rounded-full border bg-white px-3 py-1 text-sm no-underline"
              }
            >
              {r.src} · {r._count}
            </Link>
          ))}
        </div>
      </Card>
      <form action="/admin/members" className="flex gap-2">
        <Input
          name="q"
          defaultValue={q}
          placeholder="Name, phone, member number or invite code"
          aria-label="Search members"
        />
        <button className="bg-emerald rounded-xl px-4 text-sm font-medium text-white">
          Search
        </button>
      </form>
      {members.length === 0 ? (
        <Empty>No members found.</Empty>
      ) : (
        <Table
          head={["Member", "WhatsApp", "Joined", "Source", "src", "Claims", "Leads", "Invited", ""]}
        >
          {members.map((m) => (
            <tr key={m.id}>
              <td>
                <span className="font-medium">{m.user.name ?? "–"}</span>
                <br />
                <span className="text-muted font-mono text-xs">
                  {m.memberNo} · {m.inviteCode}
                </span>
                {m.user.blockedAt && (
                  <>
                    {" "}
                    <Chip tone="red">Blocked</Chip>
                  </>
                )}
                {m.user.deletedAt && (
                  <>
                    {" "}
                    <Chip tone="grey">Deleted</Chip>
                  </>
                )}
              </td>
              <td className="text-muted">{m.user.deletedAt ? "–" : formatPhone(m.user.phone)}</td>
              <td className="text-muted">{formatDate(m.joinedAt, now)}</td>
              <td>
                {SOURCE[m.sourceType]}
                {m.partner ? (
                  <span className="text-muted"> · {m.partner.displayName}</span>
                ) : m.sourceCode ? (
                  <span className="text-muted"> · {m.sourceCode}</span>
                ) : null}
              </td>
              <td className="text-muted font-mono text-xs">{m.src}</td>
              <td>{m._count.claims}</td>
              <td>{m._count.leads}</td>
              <td>{m._count.referrals}</td>
              <td>
                {!m.user.deletedAt && (
                  <details className="relative">
                    <summary className="text-emerald cursor-pointer text-sm underline">
                      Actions
                    </summary>
                    <div className="border-mint-line absolute right-0 z-10 mt-2 flex w-72 flex-col gap-3 rounded-2xl border bg-white p-4 shadow-lg">
                      <a href={`/api/admin/members/${m.id}/export`} className="text-sm">
                        Download data (JSON)
                      </a>
                      <ActionForm action={blockAction}>
                        <input type="hidden" name="userId" value={m.userId} />
                        <input type="hidden" name="blocked" value={m.user.blockedAt ? "0" : "1"} />
                        <SubmitButton size="sm" variant="secondary">
                          {m.user.blockedAt ? "Unblock" : "Block"}
                        </SubmitButton>
                      </ActionForm>
                      <ActionForm
                        action={deleteMemberAction}
                        className="border-mint-line flex flex-col gap-2 border-t pt-3"
                      >
                        <input type="hidden" name="userId" value={m.userId} />
                        <p className="text-muted text-xs">
                          Delete on request: anonymises name and number, withdraws consents.
                          Can&apos;t be undone.
                        </p>
                        <Input
                          name="confirm"
                          placeholder="Type DELETE"
                          aria-label="Type DELETE to confirm"
                        />
                        <FieldError name="confirm" />
                        <SubmitButton size="sm" variant="danger">
                          Delete member
                        </SubmitButton>
                      </ActionForm>
                    </div>
                  </details>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
      {members.length === 50 && (
        <p className="text-muted text-sm">Showing the latest 50. Search to find others.</p>
      )}
    </>
  );
}
