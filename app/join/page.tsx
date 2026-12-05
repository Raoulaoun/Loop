import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { joinAction } from "@/app/actions/auth";
import { AuthShell, PhoneInput } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Notice } from "@/components/ui";
import { describeCode } from "@/lib/attribution/lookup";
import { getCurrentUser } from "@/lib/auth";
import { formatPhone } from "@/lib/phone";
import { LOOP_GENERAL_WORDING, WHATSAPP_ALERTS_WORDING } from "@/lib/members/join";
import { attributionCookies, safeNext } from "@/lib/pending";

export const metadata: Metadata = { title: "Join Loop" };

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const sp = await searchParams;
  const next = safeNext([sp.next].flat()[0]);
  const user = await getCurrentUser();
  if (user?.member) redirect(next ?? "/perks");
  const { linkCode } = await attributionCookies();
  const invitedBy = await describeCode(linkCode);

  return (
    <AuthShell>
      <h1 className="text-2xl font-medium">Get in the Loop</h1>
      <p className="text-muted mt-2 mb-6 text-[15px]">
        Free. Perks at stores across Lebanon, codes on WhatsApp.
      </p>
      {invitedBy && (
        <Notice tone="ok" className="mb-5">
          Invited by <strong>{invitedBy}</strong>
        </Notice>
      )}
      <ActionForm action={joinAction} className="flex flex-col gap-4">
        <Field label="Your name" htmlFor="name">
          <Input
            id="name"
            name="name"
            autoComplete="given-name"
            defaultValue={user?.name ?? ""}
            required
            maxLength={80}
          />
          <FieldError name="name" />
        </Field>
        {user ? (
          <p className="text-muted text-sm">
            Joining as <span className="text-ink font-medium">{formatPhone(user.phone)}</span>
          </p>
        ) : (
          <PhoneInput />
        )}
        {!linkCode && (
          <Field label="Invite code" htmlFor="invite" optional>
            <Input
              id="invite"
              name="invite"
              autoCapitalize="characters"
              maxLength={20}
              placeholder="e.g. MAYA24"
            />
          </Field>
        )}
        {next && <input type="hidden" name="next" value={next} />}
        <div className="bg-panel flex flex-col gap-3 rounded-xl p-4">
          <Checkbox name="consent" label={LOOP_GENERAL_WORDING.text} required />
          <FieldError name="consent" />
          <Checkbox
            name="alerts"
            label={WHATSAPP_ALERTS_WORDING.text}
            hint="Optional. You can stop any time."
          />
        </div>
        <SubmitButton full pendingText="Working…">
          {user ? "Join Loop" : "Send me a code"}
        </SubmitButton>
        <p className="text-muted text-center text-[13px]">
          By joining you accept the <Link href="/terms">terms</Link> and{" "}
          <Link href="/privacy">privacy policy</Link>.
        </p>
      </ActionForm>
      <p className="text-muted mt-6 text-center text-sm">
        Already a member?{" "}
        <Link href={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}>Sign in</Link>
      </p>
    </AuthShell>
  );
}
