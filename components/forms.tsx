"use client";

import {
  createContext,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/actions";
import { buttonClass, cx, Notice } from "./ui";

const IDLE_STATE: FormState = { status: "idle" };
const StateContext = createContext<FormState>(IDLE_STATE);

/**
 * A form bound to a server action returning FormState. Shows the action's
 * message, passes field errors to <FieldError>, optionally resets on success.
 */
export function ActionForm({
  action,
  children,
  className,
  resetOnSuccess,
  showOk = true,
  initial,
}: {
  action: (prev: FormState, form: FormData) => Promise<FormState>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  showOk?: boolean;
  initial?: FormState;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, initial ?? IDLE_STATE);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.status === "ok" && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);
  return (
    <StateContext.Provider value={state}>
      <form ref={ref} action={formAction} className={className} noValidate>
        {children}
        {state.status === "error" && state.message && (
          <Notice tone="error" className="mt-1">
            <span role="alert">{state.message}</span>
          </Notice>
        )}
        {state.status === "ok" && showOk && state.message && (
          <Notice tone="ok" className="mt-1">
            <span role="status">{state.message}</span>
          </Notice>
        )}
      </form>
    </StateContext.Provider>
  );
}

export function useFormResult() {
  return useContext(StateContext);
}

export function FieldError({ name }: { name: string }) {
  const state = useContext(StateContext);
  const msg = state.fields?.[name];
  return msg ? <p className="text-chip-red text-[13px]">{msg}</p> : null;
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  full,
  pendingText,
  className,
  name,
  value,
  disabled,
}: {
  disabled?: boolean;
  children: ReactNode;
  variant?: Parameters<typeof buttonClass>[0];
  size?: "md" | "sm" | "lg";
  full?: boolean;
  pendingText?: string;
  className?: string;
  name?: string;
  value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending || disabled}
      className={cx(buttonClass(variant, size, full), className)}
    >
      {pending ? (pendingText ?? "Working…") : children}
    </button>
  );
}

export function CopyButton({
  text,
  label = "Copy",
  className,
}: {
  text: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={className ?? buttonClass("secondary", "sm")}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

export function ShareButton({
  text,
  url,
  label = "Share",
  className,
  ariaLabel,
}: {
  text: string;
  url?: string;
  label?: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className ?? buttonClass("lime", "sm")}
      aria-label={ariaLabel}
      onClick={async () => {
        url ??= window.location.href;
        if (navigator.share) {
          await navigator.share({ text, url }).catch(() => {});
        } else {
          await navigator.clipboard.writeText(`${text} ${url}`).catch(() => {});
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        }
      }}
    >
      {done ? "Link copied" : label}
    </button>
  );
}

/** Character counter for a textarea (the "0 / 240" on the canvas). */
export function CountedTextarea({
  max,
  defaultValue,
  ...props
}: React.ComponentProps<"textarea"> & { max: number }) {
  const [n, setN] = useState(String(defaultValue ?? "").length);
  return (
    <div className="flex flex-col gap-1">
      <textarea
        {...props}
        defaultValue={defaultValue}
        maxLength={max}
        onChange={(e) => setN(e.target.value.length)}
        className="border-mint-edge focus:border-emerald min-h-24 w-full rounded-xl border bg-white px-3.5 py-3 text-[15px] leading-relaxed focus:outline-none"
      />
      <p className="text-muted self-end text-xs">
        {n} / {max}
      </p>
    </div>
  );
}
