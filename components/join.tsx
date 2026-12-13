"use client";

import { usePathname } from "next/navigation";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { joinAction } from "@/app/actions/auth";
import { alertsAction } from "@/app/actions/member";
import type { FormState } from "@/lib/actions";
import { JOINED_COOKIE } from "@/lib/joined";
import { ActionForm, FieldError, SubmitButton } from "./forms";
import { trackPixel } from "./meta-pixel";
import { cx, inputClass } from "./ui";

const fieldClass = cx(inputClass, "h-[52px] rounded-2xl text-[17px] placeholder:text-muted/70");

/**
 * /join: name and WhatsApp number, one button. The values are kept in state so a
 * mistake shown by the server doesn't wipe what was typed.
 */
export function JoinForm({
  hidden,
  defaultName = "",
  defaultPhone = "",
  signedInAs,
  agreement,
}: {
  hidden: Record<string, string | undefined>;
  defaultName?: string;
  defaultPhone?: string;
  /** Already signed in (a store owner or partner): no number field. */
  signedInAs?: string;
  agreement: ReactNode;
}) {
  const [name, setName] = useState(defaultName);
  const [phone, setPhone] = useState(defaultPhone);
  const leadSent = useRef(false);
  return (
    <ActionForm action={joinAction} className="flex flex-col gap-3.5">
      <div className="flex flex-col gap-1">
        <label htmlFor="name" className="text-[16px] font-medium">
          Full name
        </label>
        <input
          id="name"
          name="name"
          autoComplete="name"
          autoCapitalize="words"
          enterKeyHint="next"
          maxLength={80}
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={fieldClass}
        />
        <FieldError name="name" />
      </div>
      {signedInAs ? (
        <p className="bg-panel text-ink rounded-2xl px-4 py-3 text-[16px]">
          Joining as <span className="font-medium">{signedInAs}</span>
        </p>
      ) : (
        <div className="flex flex-col gap-1">
          <label htmlFor="phone" className="text-[16px] font-medium">
            WhatsApp number
          </label>
          <div className="focus-within:border-emerald border-mint-edge flex h-[52px] items-center rounded-2xl border bg-white">
            <span className="text-ink border-mint-edge flex h-full items-center border-r pr-3 pl-4 text-[17px]">
              +961
            </span>
            <input
              id="phone"
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              enterKeyHint="go"
              placeholder="71 234 567"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="placeholder:text-muted/70 text-ink h-full min-w-0 flex-1 rounded-r-2xl bg-transparent px-3 text-[17px] focus:outline-none"
            />
          </div>
          <FieldError name="phone" />
        </div>
      )}
      {Object.entries(hidden).map(([k, v]) =>
        v ? <input key={k} type="hidden" name={k} value={v} /> : null,
      )}
      <LeadOnSubmit
        onSubmit={() => {
          if (leadSent.current || !name.trim() || !(signedInAs || phone.trim())) return;
          leadSent.current = true;
          trackPixel("Lead", { content_name: "join", source: hidden.src ?? null });
        }}
      />
      <SubmitButton full size="lg" pendingText="Sending your code…" className="text-[17px]">
        Get in and explore perks
      </SubmitButton>
      <p className="text-ink/80 text-center text-[15px] leading-snug">{agreement}</p>
    </ActionForm>
  );
}

/** Fires `onSubmit` when its parent form is submitted (the tap, before the server answers). */
function LeadOnSubmit({ onSubmit }: { onSubmit: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const cb = useRef(onSubmit);
  useEffect(() => {
    cb.current = onSubmit;
  });
  useEffect(() => {
    const form = ref.current?.closest("form");
    if (!form) return;
    const handler = () => cb.current();
    form.addEventListener("submit", handler);
    return () => form.removeEventListener("submit", handler);
  }, []);
  return <span ref={ref} hidden />;
}

function readJoinedCookie() {
  return document.cookie.split("; ").some((c) => c === `${JOINED_COOKIE}=1`);
}

/**
 * Right after the code is confirmed: CompleteRegistration for the pixel, a short welcome
 * and the one-tap question about WhatsApp alerts. Shown once (the cookie is cleared).
 */
export function JoinedWelcome() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [state, answer] = useActionState<FormState, FormData>(alertsAction, { status: "idle" });
  const [declined, setDeclined] = useState(false);

  // Checked on every page: the code screen lands here with a client-side navigation.
  useEffect(() => {
    if (!readJoinedCookie()) return;
    document.cookie = `${JOINED_COOKIE}=; Max-Age=0; path=/`;
    trackPixel("CompleteRegistration", { content_name: "join" });
    // Reading a cookie that only exists in the browser: this has to happen after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOpen(true);
  }, [pathname]);

  const done = state.status === "ok" || declined;
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setOpen(false), 2500);
    return () => clearTimeout(t);
  }, [done]);

  if (!open) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-3 sm:p-5">
      <section
        aria-label="Welcome to Loop"
        className="border-mint-line pointer-events-auto w-full max-w-md rounded-3xl border bg-white p-5 shadow-[0_12px_40px_rgba(16,35,31,0.18)]"
      >
        <div className="flex items-start justify-between gap-3">
          <p role="status" className="text-ink text-[19px] leading-snug font-medium">
            {pathname.startsWith("/perks") ? "You're in. Here are your perks." : "You're in."}
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="text-ink -m-2 shrink-0 p-2"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        {done ? (
          <p className="text-ink mt-2 text-[16px]">
            {declined
              ? "No problem. You can turn this on any time in My Loop."
              : "Done. We'll send you new perks on WhatsApp."}
          </p>
        ) : (
          <form action={answer} className="mt-3">
            <p className="text-ink text-[16px]">Send me new perks on WhatsApp?</p>
            <div className="mt-3 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDeclined(true)}
                className="border-emerald text-emerald hover:bg-mint min-h-12 rounded-xl border bg-white text-[16px] font-medium"
              >
                No thanks
              </button>
              <button
                name="on"
                value="1"
                className="bg-emerald min-h-12 rounded-xl text-[16px] font-medium text-white hover:bg-[#0c5a4d]"
              >
                Yes, send them
              </button>
            </div>
            {state.status === "error" && (
              <p role="alert" className="text-chip-red mt-2 text-[15px]">
                {state.message}
              </p>
            )}
          </form>
        )}
      </section>
    </div>
  );
}
