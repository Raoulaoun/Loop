import type { Metadata } from "next";
import Link from "next/link";
import { alertsAction, updateProfileAction, withdrawConsentAction } from "@/app/actions/member";
import { signOutAction } from "@/app/actions/auth";
import { ActionForm, CopyButton, FieldError, ShareButton, SubmitButton } from "@/components/forms";
import { Logo } from "@/components/logo";
import { AppFrame } from "@/components/shells";
import { Chip, Empty, Field, Input, Select } from "@/components/ui";
import { requireMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { perkTitle } from "@/lib/perks/format";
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

  return (
    <AppFrame>
      <div className="flex flex-col gap-6 p-5">
        {/* Member card */}
        <section
          className="bg-ink flex items-stretch justify-between gap-4 rounded-3xl p-5 text-white"
          aria-label="Member card"
        >
          <div className="flex flex-col justify-between gap-6">
            <Logo tone="onInk" className="h-8 w-auto self-start" />
            <div>
              <p className="text-mint-soft text-xs">Member</p>
              <p className="text-xl font-medium">{user.name}</p>
              <p className="text-lime mt-1 font-mono text-sm tracking-widest">{member.memberNo}</p>
            </div>
          </div>
          <div
            className="size-28 shrink-0 self-center rounded-xl bg-white p-2"
            dangerouslySetInnerHTML={{ __html: qr }}
          />
        </section>

        {/* Codes */}
        <section className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="text-lg font-medium">My codes</h2>
            <span className="text-muted text-sm">{ready.length} ready</span>
          </div>
          {claims.length === 0 ? (
            <Empty>
              No codes yet. <Link href="/perks">Find a perk</Link>
            </Empty>
          ) : (
            <ul className="divide-mint-line border-mint-line flex flex-col divide-y rounded-2xl border">
              {claims.map((c) => {
                const st =
                  c.status === "ISSUED" && c.expiresAt <= now ? STATUS.EXPIRED : STATUS[c.status];
                return (
                  <li key={c.id}>
                    <Link
                      href={`/me/claimed/${c.code}`}
                      className="text-ink hover:bg-panel hover:text-ink flex items-center justify-between gap-3 p-4 no-underline"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{c.store.name}</p>
                        <p className="text-muted truncate text-sm">
                          {perkTitle(c.perk)} · <span className="font-mono">{c.code}</span>
                        </p>
                        {c.status === "ISSUED" && c.expiresAt > now && (
                          <p className="text-muted text-xs">
                            Valid until {formatDate(c.expiresAt, now)}
                          </p>
                        )}
                      </div>
                      <Chip tone={st.tone}>{st.label}</Chip>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Invite */}
        <section className="bg-mint flex flex-col gap-3 rounded-2xl p-5">
          <h2 className="text-lg font-medium">Invite friends</h2>
          <p className="text-muted text-[15px]">
            Share your code. Friends who join with it are counted here.
          </p>
          <div className="flex items-center justify-between gap-3 rounded-xl bg-white px-4 py-3">
            <span className="font-mono text-lg tracking-wider">{member.inviteCode}</span>
            <CopyButton text={member.inviteCode} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">
              <strong>{referrals}</strong> {referrals === 1 ? "friend has" : "friends have"} joined
            </p>
            <ShareButton
              text={`Join me on Loop for free perks across Lebanon. My code: ${member.inviteCode}`}
              url={inviteUrl}
            />
          </div>
          <p className="text-muted text-xs">
            Referral rewards are announced on WhatsApp. Your invites already count.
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
            <ul className="divide-mint-line border-mint-line flex flex-col divide-y rounded-2xl border">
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
            className="border-mint-line flex items-center justify-between gap-3 rounded-2xl border p-4"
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
        <details className="border-mint-line rounded-2xl border p-4">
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
