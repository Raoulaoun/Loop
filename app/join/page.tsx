import { recordClickSafely } from "@/lib/links";
import { visitor } from "@/lib/links/visitor";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { joinAction } from "@/app/actions/auth";
import { AuthShell, PhoneInput, StepLabel } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Field, Input, Notice } from "@/components/ui";
import { describeCode } from "@/lib/attribution/lookup";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { STORE_CONTACT_WORDING } from "@/lib/claims/claim";
import { LOOP_GENERAL_WORDING, WHATSAPP_ALERTS_WORDING } from "@/lib/members/join";
import { pickSrc, recordJoinVisit } from "@/lib/members/source";
import { attributionCookies, safeNext, srcCookie } from "@/lib/pending";

export const metadata: Metadata = { title: "Join Loop" };

export default async function JoinPage({ searchParams }: PageProps<"/join">) {
  const sp = await searchParams;
  const next = safeNext([sp.next].flat()[0]);
  const user = await getCurrentUser();
  if (user?.member) redirect(next ?? "/perks");
  const { linkCode } = await attributionCookies();
  const invitedBy = await describeCode(linkCode);
  // A store's own sign-up link: /join?shop=<slug>.
  const shopSlug = [sp.shop].flat()[0];
  const shopRow = shopSlug
    ? await db.store.findUnique({
        where: { slug: shopSlug },
        select: { slug: true, name: true, status: true, demo: true },
      })
    : null;
  const shop =
    shopRow && ["LIVE", "PAUSED"].includes(shopRow.status) && shopRow.demo === (user?.demo ?? false)
      ? shopRow
      : null;
  // A visit through the shop's link counts as a click on it (lib/links); not for demo shops.
  if (shop && !shop.demo)
    await recordClickSafely({ kind: "SHOP", ref: shop.slug, ...(await visitor()) });
  // Sign-up source (/join?src=ig_bio): kept in a hidden field and saved on the member.
  const src = pickSrc([sp.src].flat()[0], await srcCookie());
  if (!user?.demo) await recordJoinVisit({ ...(await visitor()), src });

  return (
    <AuthShell back={next ?? "/"}>
      <StepLabel>Step 1 of 2</StepLabel>
      <h1 className="mt-1 text-[28px] leading-tight font-medium">Get in the Loop</h1>
      <p className="text-muted mt-2 mb-6 text-[16px]">
        Free, takes a minute. We&apos;ll send a code to your WhatsApp.
      </p>
      {shop && (
        <Notice tone="ok" className="mb-5">
          By joining here, you agree to hear from <strong>{shop.name}</strong>. You can opt out any
          time.
        </Notice>
      )}
      {invitedBy && (
        <Notice tone="ok" className="mb-5">
          Invited by <strong>{invitedBy}</strong>
        </Notice>
      )}
      <ActionForm action={joinAction} className="flex flex-col gap-4">
        <Field label="Full name" htmlFor="name">
          <Input
            id="name"
            name="name"
            autoComplete="name"
            placeholder="Maya Khoury"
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
              placeholder="FROM A FRIEND OR CREATOR"
              className="uppercase placeholder:normal-case placeholder:uppercase"
            />
          </Field>
        )}
        {next && <input type="hidden" name="next" value={next} />}
        {shop && <input type="hidden" name="shop" value={shop.slug} />}
        <input type="hidden" name="src" value={src} />
        <div className="mt-1 flex flex-col gap-4">
          <ConsentBox
            name="consent"
            required
            label={
              <>
                {LOOP_GENERAL_WORDING.text}{" "}
                <Link href="/privacy" className="underline underline-offset-2">
                  Privacy
                </Link>
              </>
            }
          />
          <FieldError name="consent" />
          <ConsentBox name="alerts" label={WHATSAPP_ALERTS_WORDING.text.replace(/\.$/, "")} />
          {shop && (
            <ConsentBox
              name="shopContact"
              defaultChecked
              label={`${STORE_CONTACT_WORDING.text(shop.name)} on WhatsApp about its offers`}
            />
          )}
        </div>
        <div className="mt-6">
          <SubmitButton full pendingText="Working…">
            {user ? "Join Loop" : "Send my code"}
          </SubmitButton>
          <p className="text-muted mt-3 text-center text-[14px]">
            We never share your number with a store unless you choose it.
          </p>
        </div>
      </ActionForm>
      <p className="text-muted mt-6 text-center text-sm">
        Already a member?{" "}
        <Link href={next ? `/signin?next=${encodeURIComponent(next)}` : "/signin"}>Sign in</Link>
        {" • "}
        <Link href="/terms">Terms</Link>
      </p>
    </AuthShell>
  );
}

function ConsentBox({
  label,
  ...props
}: React.ComponentProps<"input"> & { label: React.ReactNode }) {
  return (
    <label className="text-muted flex items-start gap-3 text-[15px] leading-snug">
      <input type="checkbox" {...props} className="accent-emerald mt-0.5 size-[22px] shrink-0" />
      <span>{label}</span>
    </label>
  );
}
