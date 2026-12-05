import Link from "next/link";
import type { ReactNode } from "react";
import { resendAction, verifyAction } from "@/app/actions/auth";
import { formatPhone } from "@/lib/phone";
import type { Pending } from "@/lib/pending";
import { ActionForm, FieldError, SubmitButton } from "./forms";
import { Logo } from "./logo";
import { Input, Notice } from "./ui";

/** Centred card on mint for sign-in, join and verify (canvas boards 2 and 3). */
export function AuthShell({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div className="bg-mint flex min-h-full flex-1 flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-5">
        <Link href="/" aria-label="Loop home">
          <Logo className="h-8 w-auto" />
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-16 sm:pt-10">
        <div
          className={`w-full ${wide ? "max-w-xl" : "max-w-md"} border-mint-line rounded-3xl border bg-white p-6 sm:p-8`}
        >
          {children}
        </div>
      </main>
    </div>
  );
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
      <div className="flex">
        <span className="border-mint-edge bg-panel text-muted flex h-12 items-center rounded-l-xl border border-r-0 px-3 text-[15px]">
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
          className="rounded-l-none"
          required
        />
      </div>
      <p className="text-muted text-[13px]">Another country? Start with + and the country code.</p>
      <FieldError name={name} />
    </div>
  );
}

/** Board 3 · Verify number. */
export function VerifyStep({ pending, back }: { pending: Pending; back: string }) {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-medium">Check your WhatsApp</h1>
        <p className="text-muted mt-2 text-[15px]">
          We sent a 6-digit code to{" "}
          <span className="text-ink font-medium">{formatPhone(pending.phone)}</span>. It expires in
          10 minutes.
        </p>
      </div>
      {pending.devCode && (
        <Notice tone="warn">
          Test mode: no WhatsApp message was sent. Your code is{" "}
          <strong className="tracking-widest">{pending.devCode}</strong>.
        </Notice>
      )}
      <ActionForm action={verifyAction} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="code" className="text-sm font-medium">
            Code
          </label>
          <Input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            autoFocus
            className="text-center text-2xl tracking-[0.5em]"
            required
          />
        </div>
        <SubmitButton full pendingText="Checking…">
          Continue
        </SubmitButton>
      </ActionForm>
      <div className="flex items-center justify-between text-sm">
        <Link href={back}>Change number</Link>
        <ActionForm action={resendAction} className="flex flex-col items-end">
          <button type="submit" className="text-emerald underline underline-offset-2">
            Send a new code
          </button>
        </ActionForm>
      </div>
    </div>
  );
}
