import Link from "next/link";
import type { ReactNode } from "react";
import { resendAction, signOutAction, verifyAction } from "@/app/actions/auth";
import { formatPhone } from "@/lib/phone";
import type { Pending } from "@/lib/pending";
import { ActionForm, FieldError, SubmitButton } from "./forms";
import { Logo } from "./logo";
import { OtpInput, ResendButton } from "./otp";
import { cx, Input, Notice } from "./ui";

/**
 * Sign-in, join and verify (boards 2 and 3). On a phone the screen is plain white with a
 * back arrow; on wider screens the form sits in a card on mint, beside a photo when given.
 */
export function AuthShell({
  children,
  wide,
  back = "/",
  photo,
}: {
  children: ReactNode;
  wide?: boolean;
  back?: string;
  photo?: { src: string; position?: string; caption?: ReactNode };
}) {
  return (
    <div className="sm:bg-mint flex min-h-full flex-1 flex-col bg-white">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-5">
        <Link href={back} aria-label="Back" className="text-ink -ml-1 p-2 sm:hidden">
          <svg
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <Link href="/" aria-label="Loop home" className="hidden sm:block">
          <Logo className="h-9 w-auto" />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-0 pb-10 sm:px-4 sm:pt-6 sm:pb-16">
        <div
          className={cx(
            "sm:border-mint-line flex w-full overflow-hidden sm:rounded-[28px] sm:border sm:bg-white",
            photo ? "max-w-5xl" : wide ? "max-w-xl" : "max-w-md",
          )}
        >
          {photo && (
            <div className="relative hidden w-[46%] shrink-0 lg:block">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.src}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={photo.position ? { objectPosition: photo.position } : undefined}
              />
              {photo.caption && (
                <div className="bg-ink/85 absolute inset-x-5 bottom-5 rounded-2xl p-5 text-white backdrop-blur">
                  {photo.caption}
                </div>
              )}
            </div>
          )}
          <div className="min-w-0 flex-1 px-6 pt-2 sm:p-8">{children}</div>
        </div>
      </main>
    </div>
  );
}

/** "Step 1 of 2" above an auth title. */
export function StepLabel({ children }: { children: ReactNode }) {
  return <p className="text-emerald text-[15px]">{children}</p>;
}

/** WhatsApp number field: +961 shown in front, other countries typed with "+". */
export function PhoneInput({
  name = "phone",
  defaultValue,
  autoFocus,
}: {
  name?: string;
  defaultValue?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={name} className="text-sm font-medium">
        WhatsApp number
      </label>
      <div className="flex gap-2">
        <span className="border-mint-edge bg-panel text-ink flex h-12 items-center rounded-xl border px-3.5 text-[16px]">
          +961
        </span>
        <Input
          id={name}
          name={name}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="71 234 567"
          defaultValue={defaultValue}
          autoFocus={autoFocus}
          required
        />
      </div>
      <p className="sr-only">Another country? Start with + and the country code.</p>
      <FieldError name={name} />
    </div>
  );
}

const CONFIRM_LABEL = {
  join: "Confirm and see perks",
  signin: "Continue",
  store: "Continue",
  partner: "Continue",
} as const;

/** Board 3 · Verify number. */
export function VerifyStep({
  pending,
  back,
  changeLabel = "Change",
  resendAfter,
}: {
  pending: Pending;
  back: string;
  changeLabel?: string;
  resendAfter?: number;
}) {
  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col sm:min-h-0">
      <StepLabel>Step 2 of 2</StepLabel>
      <h1 className="mt-1 text-[28px] leading-tight font-medium">Check your WhatsApp</h1>
      <p className="text-muted mt-2 text-[16px]">
        We sent a 6-digit code to {formatPhone(pending.phone)}.{" "}
        <Link href={back} className="underline underline-offset-2">
          {changeLabel}
        </Link>
      </p>
      {pending.devCode && (
        <Notice tone="warn" className="mt-4">
          Test mode: no WhatsApp message was sent. Your code is{" "}
          <strong className="tracking-widest">{pending.devCode}</strong>.
        </Notice>
      )}
      <ActionForm action={verifyAction} className="mt-6 flex flex-1 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="code" className="text-sm font-medium">
            Code
          </label>
          <OtpInput />
          <FieldError name="code" />
        </div>
        <ResendButton action={resendAction} seconds={resendAfter} />
        <div className="bg-panel text-muted flex items-start gap-3 rounded-2xl p-4 text-[15px]">
          <svg
            viewBox="0 0 24 24"
            className="text-emerald mt-0.5 size-5 shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            aria-hidden
          >
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          This keeps Loop real: one member per number, so stores trust our perks.
        </div>
        <div className="mt-auto pt-6">
          <SubmitButton full pendingText="Checking…">
            {CONFIRM_LABEL[pending.purpose]}
          </SubmitButton>
        </div>
      </ActionForm>
    </div>
  );
}

/**
 * Says whose account a form will use when someone is already signed in on this device,
 * with a way to switch: signs out and comes back to `next` so they can use another number.
 */
export function SignedInAs({
  name,
  phone,
  next,
  what,
  className,
}: {
  name: string | null;
  phone: string;
  next: string;
  what: string;
  className?: string;
}) {
  return (
    <div className={cx("border-mint-line bg-panel rounded-xl border px-4 py-3 text-sm", className)}>
      <p className="text-muted leading-relaxed">
        You&apos;re signed in as{" "}
        <span className="text-ink font-medium">
          {name ? `${name} • ` : ""}
          {formatPhone(phone)}
        </span>
        . {what}
      </p>
      <form action={signOutAction} className="mt-2">
        <input type="hidden" name="next" value={next} />
        <button className="text-emerald font-medium underline underline-offset-4">
          Not you? Use another number
        </button>
      </form>
    </div>
  );
}
