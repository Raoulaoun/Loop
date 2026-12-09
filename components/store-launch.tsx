import Link from "next/link";
import type { SetupStep } from "@/lib/stores/setup";
import { cx } from "./ui";

const STAGES = [
  "Account created",
  "Add logo, photos and a perk",
  "We review (up to 1 day)",
  "Live",
];

/**
 * Top of every store panel page until the store is approved: the four stages and a
 * "Your store page is not live yet" banner with the checklist.
 */
export function StoreLaunch({
  status,
  steps,
}: {
  status: "SETTING_UP" | "IN_REVIEW";
  steps: SetupStep[];
}) {
  const todo = steps.filter((s) => !s.done);
  // 0-based index of the stage the store is at.
  const at = status === "IN_REVIEW" ? 2 : todo.length === 0 ? 2 : 1;
  return (
    <section aria-label="Getting your store live" className="flex flex-col gap-4">
      <ol className="grid grid-cols-4 gap-2">
        {STAGES.map((label, i) => {
          const done = i < at;
          const current = i === at;
          return (
            <li
              key={label}
              className="flex flex-col gap-2"
              aria-current={current ? "step" : undefined}
            >
              <span
                className={cx(
                  "h-2 rounded-full",
                  done ? "bg-emerald" : current ? "bg-lime" : "bg-mint-line",
                )}
              />
              <span
                className={cx(
                  "text-[13px] leading-snug",
                  done || current ? "text-ink font-medium" : "text-muted",
                )}
              >
                {i + 1}. {label}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="border-mint-line rounded-2xl border bg-white p-5">
        <p className="text-[17px] font-medium">Your store page is not live yet</p>
        <p className="text-muted mt-1 text-[15px]">
          {status === "IN_REVIEW"
            ? "We're checking your page, photos and perk, usually within a day. We'll message you on WhatsApp when it's live."
            : todo.length
              ? "Finish these, then send your store for review on the Get your store live page."
              : "All done. Send your store for review on the Get your store live page."}
        </p>
        <ul className="mt-3 flex flex-col gap-2">
          {steps.map((s) => (
            <li key={s.key} className="flex items-start gap-3 text-[15px]">
              <span
                aria-hidden
                className={cx(
                  "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[12px]",
                  s.done ? "bg-emerald text-white" : "border-mint-edge border",
                )}
              >
                {s.done ? "✓" : ""}
              </span>
              <span className="min-w-0 flex-1">
                {s.done || status !== "SETTING_UP" ? (
                  <span className={s.done ? "text-muted" : ""}>{s.title}</span>
                ) : (
                  <Link href={s.href} className="font-medium">
                    {s.title}
                  </Link>
                )}
                {!s.done && <span className="text-muted block text-[13px]">{s.hint}</span>}
              </span>
              <span className="sr-only">{s.done ? "Done" : "To do"}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
