import type { Metadata } from "next";
import Link from "next/link";
import { alertsAction, updateProfileAction, withdrawConsentAction } from "@/app/actions/member";
import { signOutAction } from "@/app/actions/auth";
import { ActionForm, FieldError, ShareButton, SubmitButton } from "@/components/forms";
import { Logo } from "@/components/logo";
import { AccountMenu, AppFrame } from "@/components/shells";
import { buttonClass, Chip, Empty, Field, Input, Select } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { perkBadge } from "@/lib/perks/format";
import { formatPhone } from "@/lib/phone";
import { qrSvg } from "@/lib/qr";
import { formatDate } from "@/lib/time";

export const metadata: Metadata = { title: "My Loop" };

const STATUS: Record<string, { label: string; tone: "green" | "grey" | "amber" | "red" }> = {
  ISSUED: { label: "Ready to use", tone: "green" },
  USED: { label: "Used", tone: "grey" },
  EXPIRED: { label: "Expired", tone: "amber" },
  CANCELLED: { label: "Cancelled", tone: "red" },
};

export default async function MyLoopPage() {
  const { user, member } = await requireMember("/me");
  const now = new Date();
  const [claims, referrals, consents] = await Promise.all([
    db.claim.findMany({
      where: { memberId: member.id },
      include: { perk: true, store: true },
      orderBy: { createdAt: "desc" },
    }),
    db.member.count({ where: { referrerId: member.id } }),
    db.consent.findMany({
      where: { memberId: member.id, withdrawnAt: null },
      include: { store: { select: { id: true, name: true } } },
    }),
  ]);
  const qr = await qrSvg(`LOOP-MEMBER:${member.memberNo}`);
  const appUrl = process.env.APP_URL ?? "";
  const inviteUrl = `${appUrl}/r/${member.inviteCode}`;
  const storeConsents = consents.filter((c) => c.scope === "STORE_CONTACT" && c.store);
  const alertsOn = consents.some((c) => c.scope === "WHATSAPP_ALERTS");
  const ready = claims.filter((c) => c.status === "ISSUED" && c.expiresAt > now);

  const daysLeft = (d: Date) => Math.max(1, Math.ceil((d.getTime() - now.getTime()) / 86_400_000));

  return (
    <AppFrame header={false} tint>
      <div className="flex flex-col gap-5 px-6 pt-7 pb-8">
        <div className="flex items-center justify-between">
          <h1 className="text-[30px] font-medium">My Loop</h1>
          <AccountMenu user={user} />
        </div>

        {/* Member card */}
        <section aria-label="Member card">
          <div className="bg-ink flex items-center justify-between gap-4 rounded-[22px] p-5 text-white">
            <div className="flex min-w-0 flex-col gap-5">
              <Logo tone="onInk" className="h-11 w-auto self-start" />
              <div className="min-w-0">
                <p className="truncate text-xl font-medium">{user.name}</p>
                <p className="text-mint-soft mt-0.5 text-[15px] tracking-[0.12em]">
                  LP • {member.memberNo}
                </p>
              </div>
            </div>
            <div
              className="size-[104px] shrink-0 rounded-xl bg-white p-2"
              dangerouslySetInnerHTML={{ __html: qr }}
            />
          </div>
          <p className="text-muted mt-3 text-center text-[15px]">Show this card in partner shops</p>
        </section>

        {/* Codes */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-xl font-medium">My codes</h2>
            {ready.length > 0 && <span className="text-muted text-sm">{ready.length} ready</span>}
          </div>
          {claims.length === 0 ? (
            <Empty>
              No codes yet. <Link href="/perks">Find a perk</Link>
            </Empty>
          ) : (
            <ul className="flex flex-col gap-3">
              {claims.map((c) => {
                const live = c.status === "ISSUED" && c.expiresAt > now;
                const st = c.status === "ISSUED" && !live ? STATUS.EXPIRED : STATUS[c.status];
                return (
                  <li key={c.id}>
                    <Link
                      href={`/me/claimed/${c.code}`}
                      className="border-mint-line text-ink hover:border-emerald hover:text-ink flex items-center justify-between gap-3 rounded-2xl border bg-white px-4 py-3.5 no-underline"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[16px] font-medium">
                          {c.store.name} • {perkBadge(c.perk)}
                        </p>
                        <p className="text-muted mt-0.5 text-[15px] tracking-[0.08em]">{c.code}</p>
                      </div>
                      <Chip tone={st.tone}>
                        {live ? `Expires in ${daysLeft(c.expiresAt)} days` : st.label}
                      </Chip>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Invite */}
        <section className="bg-ink flex items-center justify-between gap-3 rounded-2xl p-4 text-white">
          <div className="min-w-0">
            <p className="text-[16px] font-medium">Invite friends to Loop</p>
            <p className="text-lime mt-1 text-[15px]">Your code: {member.inviteCode}</p>
            {referrals > 0 && (
              <p className="text-mint-soft mt-1 text-xs">
                {referrals} {referrals === 1 ? "friend has" : "friends have"} joined
              </p>
            )}
          </div>
          <ShareButton
            text={`Join me on Loop for free perks across Lebanon. My code: ${member.inviteCode}`}
            url={inviteUrl}
            className={buttonClass("lime", "md")}
          />
        </section>

        <section className="bg-mint flex items-start gap-3 rounded-2xl p-4 text-[15px]">
          <svg
            viewBox="0 0 24 24"
            className="text-emerald mt-0.5 size-6 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            aria-hidden
          >
            <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
            <path d="M9 8h6M9 12h6" />
          </svg>
          <p>
            <strong className="font-medium">Used a code?</strong> Send your receipt on WhatsApp to
            enter this month&apos;s giveaway.
          </p>
        </section>

        {/* Privacy and alerts */}
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Who can contact me</h2>
          {storeConsents.length === 0 ? (
            <p className="text-muted text-sm">
              No stores. When you tick &ldquo;Let the store contact me&rdquo; on a claim, it shows
              here.
            </p>
          ) : (
            <ul className="divide-mint-line border-mint-line flex flex-col divide-y rounded-2xl border bg-white">
              {storeConsents.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 p-4">
                  <div>
                    <p className="font-medium">{c.store!.name}</p>
                    <p className="text-muted text-xs">Since {formatDate(c.givenAt, now)}</p>
                  </div>
                  <ActionForm action={withdrawConsentAction} className="flex flex-col items-end">
                    <input type="hidden" name="storeId" value={c.store!.id} />
                    <SubmitButton variant="ghost" size="sm" pendingText="…">
                      Stop
                    </SubmitButton>
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          <ActionForm
            action={alertsAction}
            className="border-mint-line flex items-center justify-between gap-3 rounded-2xl border bg-white p-4"
          >
            <div>
              <p className="font-medium">New perks on WhatsApp</p>
              <p className="text-muted text-sm">{alertsOn ? "On" : "Off"}</p>
            </div>
            <input type="hidden" name="on" value={alertsOn ? "0" : "1"} />
            <SubmitButton variant="secondary" size="sm">
              {alertsOn ? "Turn off" : "Turn on"}
            </SubmitButton>
          </ActionForm>
        </section>

        {/* Profile */}
        <details className="border-mint-line rounded-2xl border bg-white p-4">
          <summary className="cursor-pointer font-medium">My details</summary>
          <ActionForm action={updateProfileAction} className="mt-4 flex flex-col gap-4">
            <p className="text-muted text-sm">WhatsApp: {formatPhone(user.phone)}</p>
            <Field label="Name" htmlFor="name">
              <Input id="name" name="name" defaultValue={user.name ?? ""} maxLength={80} />
              <FieldError name="name" />
            </Field>
            <Field label="Area" htmlFor="area" optional>
              <Input
                id="area"
                name="area"
                defaultValue={member.area ?? ""}
                placeholder="e.g. Achrafieh"
                maxLength={60}
              />
            </Field>
            <Field label="Age" htmlFor="ageBand" optional>
              <Select id="ageBand" name="ageBand" defaultValue={member.ageBand ?? ""}>
                <option value="">Prefer not to say</option>
                {["18-24", "25-34", "35-44", "45+"].map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </Select>
            </Field>
            <SubmitButton>Save</SubmitButton>
          </ActionForm>
          <p className="text-muted mt-4 text-sm">
            To get a copy of your data or delete your account, message Loop on WhatsApp. See the{" "}
            <Link href="/privacy">privacy policy</Link>.
          </p>
        </details>

        <form action={signOutAction}>
          <button className="text-muted text-sm underline">Sign out</button>
        </form>
      </div>
    </AppFrame>
  );
}
