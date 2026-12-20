import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

// Presentational building blocks in the canvas style: Rubik, emerald buttons
// (12px radius, 48px tall), white cards with a mint-line border and 16px radius.

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "lime" | "dark";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-emerald text-white hover:bg-[#0c5a4d] hover:text-white",
  secondary: "border border-emerald bg-white text-emerald hover:bg-mint hover:text-ink",
  ghost: "text-emerald hover:bg-mint hover:text-ink",
  danger:
    "border border-chip-red/40 bg-white text-chip-red hover:bg-chip-red-bg hover:text-chip-red",
  lime: "bg-lime text-ink hover:bg-[#b7e44a] hover:text-ink",
  dark: "bg-ink text-white hover:bg-ink-2 hover:text-white",
};

export function buttonClass(
  variant: Variant = "primary",
  size: "md" | "sm" | "lg" = "md",
  full = false,
) {
  return cx(
    "inline-flex items-center justify-center gap-2 rounded-xl font-medium no-underline transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    size === "sm"
      ? "min-h-10 px-3.5 text-sm"
      : size === "lg"
        ? "min-h-14 px-6 text-base"
        : "min-h-12 px-4.5 text-[15px]",
    full && "w-full",
    VARIANTS[variant],
  );
}

export function ButtonLink({
  variant,
  size,
  full,
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: "md" | "sm" | "lg"; full?: boolean }) {
  return <Link {...props} className={cx(buttonClass(variant, size, full), className)} />;
}

export function Card({ className, children, ...props }: ComponentProps<"div">) {
  return (
    <div {...props} className={cx("border-mint-line rounded-2xl border bg-white p-5", className)}>
      {children}
    </div>
  );
}

export function SectionTitle({
  children,
  action,
  className,
}: {
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex items-baseline justify-between gap-3", className)}>
      <h2 className="text-lg font-medium">{children}</h2>
      {action}
    </div>
  );
}

export function PageTitle({
  title,
  sub,
  action,
}: {
  title: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-medium md:text-[30px]">{title}</h1>
        {sub && <p className="text-muted mt-1.5 text-[15px]">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export type ChipTone = "green" | "amber" | "grey" | "blue" | "red" | "lime";
const CHIP: Record<ChipTone, string> = {
  green: "bg-chip-green-bg text-chip-green",
  amber: "bg-chip-amber-bg text-chip-amber",
  grey: "bg-chip-grey-bg text-chip-grey",
  blue: "bg-chip-blue-bg text-chip-blue",
  red: "bg-chip-red-bg text-chip-red",
  lime: "bg-lime text-ink",
};

export function Chip({
  tone = "grey",
  children,
  className,
}: {
  tone?: ChipTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs whitespace-nowrap",
        CHIP[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Store status → chip. */
export function StoreStatusChip({
  status,
  pauseReason,
}: {
  status: string;
  pauseReason?: string | null;
}) {
  const map: Record<string, [ChipTone, string]> = {
    LIVE: ["green", "Live"],
    IN_REVIEW: ["amber", "In review"],
    PAUSED: [
      "grey",
      pauseReason === "BALANCE"
        ? "Paused · balance"
        : pauseReason === "BUDGET"
          ? "Paused · budget"
          : "Paused",
    ],
    SETTING_UP: ["blue", "Setting up"],
    SUSPENDED: ["red", "Suspended"],
    UNVERIFIED: ["grey", "Number not confirmed"],
  };
  const [tone, label] = map[status] ?? ["grey", status];
  return <Chip tone={tone}>{label}</Chip>;
}

export function Stat({
  label,
  value,
  sub,
  dark,
  className,
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  dark?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cx(
        "rounded-2xl p-4.5",
        dark ? "bg-ink" : "border-mint-line border bg-white",
        className,
      )}
    >
      <p className={cx("text-[13px]", dark ? "text-mint-soft" : "text-muted")}>{label}</p>
      <p className={cx("mt-1.5 text-[28px] leading-tight font-medium", dark && "text-white")}>
        {value}
      </p>
      {sub && <p className={cx("mt-1 text-[13px]", dark ? "text-lime" : "text-muted")}>{sub}</p>}
    </div>
  );
}

export function Notice({
  tone = "info",
  children,
  className,
}: {
  tone?: "info" | "warn" | "error" | "ok";
  children: ReactNode;
  className?: string;
}) {
  const t = {
    info: "bg-panel text-muted",
    warn: "bg-chip-amber-bg text-chip-amber",
    error: "bg-chip-red-bg text-chip-red",
    ok: "bg-chip-green-bg text-chip-green",
  }[tone];
  return (
    <div className={cx("rounded-xl px-4 py-3 text-sm leading-relaxed", t, className)}>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="bg-panel text-muted rounded-xl px-4 py-6 text-center text-sm">{children}</p>;
}

export function Progress({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      className="bg-mint h-2.5 rounded-full"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="bg-emerald h-2.5 rounded-full" style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Simple responsive table with the canvas row dividers. */
export function Table({
  head,
  children,
  className,
}: {
  head: ReactNode[];
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("border-mint-line overflow-x-auto rounded-2xl border bg-white", className)}>
      <table className="w-full min-w-[640px] border-collapse text-left text-sm">
        <thead>
          <tr className="text-muted text-[13px]">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-3 font-normal">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-mint-line [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle [&>tr]:border-t">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function Label({
  htmlFor,
  children,
  optional,
}: {
  htmlFor?: string;
  children: ReactNode;
  optional?: boolean;
}) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium">
      {children} {optional && <span className="text-muted font-normal">(optional)</span>}
    </label>
  );
}

export const inputClass =
  "h-12 w-full rounded-xl border border-mint-edge bg-white px-3.5 text-[15px] text-ink placeholder:text-[#8aa39c] focus:border-emerald focus:outline-none aria-[invalid=true]:border-chip-red";

export function Input(props: ComponentProps<"input">) {
  return <input {...props} className={cx(inputClass, props.className)} />;
}

export function Textarea(props: ComponentProps<"textarea">) {
  return (
    <textarea
      {...props}
      className={cx(inputClass, "h-auto min-h-24 py-3 leading-relaxed", props.className)}
    />
  );
}

export function Select(props: ComponentProps<"select">) {
  return <select {...props} className={cx(inputClass, "appearance-auto", props.className)} />;
}

export function Checkbox({
  label,
  hint,
  ...props
}: ComponentProps<"input"> & { label: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex items-start gap-3 text-sm leading-relaxed">
      <input type="checkbox" {...props} className="accent-emerald mt-0.5 size-5.5 shrink-0" />
      <span>
        <span className="font-medium">{label}</span>
        {hint && (
          <>
            <br />
            <span className="text-muted">{hint}</span>
          </>
        )}
      </span>
    </label>
  );
}

/** Pill radio group (the canvas "How customers buy" / perk type buttons). */
export function Pills({
  name,
  options,
  defaultValue,
}: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <label key={o.value} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            value={o.value}
            defaultChecked={o.value === defaultValue}
            className="peer sr-only"
          />
          <span className="border-mint-edge peer-checked:border-emerald peer-checked:bg-emerald peer-focus-visible:outline-emerald flex min-h-11 items-center rounded-full border bg-white px-4 text-sm peer-checked:text-white peer-focus-visible:outline-2">
            {o.label}
          </span>
        </label>
      ))}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  optional,
  hint,
  children,
}: {
  label: ReactNode;
  htmlFor?: string;
  optional?: boolean;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={htmlFor} optional={optional}>
        {label}
      </Label>
      {children}
      {hint && <p className="text-muted text-[13px]">{hint}</p>}
    </div>
  );
}

export function DefinitionRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="border-mint-line flex items-center justify-between gap-4 border-b py-3 text-[15px] last:border-0">
      <span>{label}</span>
      <span className="text-muted text-right">{children}</span>
    </div>
  );
}

/** Message passed back in ?done= after an admin action (see app/actions/admin.ts). */
export function DoneNotice({ value }: { value: string | string[] | undefined }) {
  const msg = [value].flat()[0];
  return msg ? (
    <Notice tone="ok">
      <span role="status">{msg.slice(0, 200)}</span>
    </Notice>
  ) : null;
}
