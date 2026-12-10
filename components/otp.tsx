"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import type { FormState } from "@/lib/actions";
import { cx } from "./ui";

/**
 * Six boxes for the WhatsApp code (board 3). One real input (id="code") sits over the
 * boxes, so paste, autofill and screen readers work as with a normal field.
 */
export function OtpInput({
  length = 6,
  autoSubmit,
}: {
  length?: number;
  /** Send the form as soon as all digits are in (typed, pasted or filled from the SMS bar). */
  autoSubmit?: boolean;
}) {
  const [value, setValue] = useState("");
  const [focused, setFocused] = useState(true);
  return (
    <div className="relative">
      <div className="grid grid-cols-6 gap-2.5" aria-hidden>
        {Array.from({ length }, (_, i) => {
          const active = focused && i === Math.min(value.length, length - 1);
          return (
            <span
              key={i}
              className={cx(
                "flex h-14 items-center justify-center rounded-xl border bg-white text-2xl",
                value[i] || active ? "border-emerald border-2" : "border-mint-edge",
              )}
            >
              {value[i] ?? ""}
            </span>
          );
        })}
      </div>
      <input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        autoFocus
        required
        value={value}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, "").slice(0, length);
          setValue(next);
          if (autoSubmit && next.length === length && next !== value) {
            const form = e.target.form;
            // After React commits the value, so the form sends all digits.
            setTimeout(() => form?.requestSubmit(), 0);
          }
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
        aria-label="6-digit code"
      />
    </div>
  );
}

/** "Didn't get it? Resend in 0:42", then a link that asks for a new code. */
export function ResendButton({
  action,
  seconds = 60,
}: {
  action: () => Promise<FormState>;
  seconds?: number;
}) {
  const [left, setLeft] = useState(seconds);
  const [note, setNote] = useState<FormState | null>(null);
  const [busy, start] = useTransition();
  const router = useRouter();
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return (
    <div className="text-muted text-[15px]">
      Didn&apos;t get it?{" "}
      {left > 0 ? (
        <span>
          Resend in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
        </span>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const res = await action();
              setNote(res);
              setLeft(seconds);
              router.refresh();
            })
          }
          className="text-emerald underline underline-offset-2"
        >
          {busy ? "Sending…" : "Resend code"}
        </button>
      )}
      {note?.message && (
        <p role="status" className={note.status === "error" ? "text-chip-red mt-1" : "mt-1"}>
          {note.message}
        </p>
      )}
    </div>
  );
}
