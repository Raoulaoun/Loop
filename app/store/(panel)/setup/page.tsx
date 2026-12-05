import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { businessAction, submitStoreAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Notice, PageTitle, Progress } from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { setupSteps } from "@/lib/stores/setup";

export const metadata: Metadata = { title: "Get your store live" };

/** Board B · Get your store live. */
export default async function SetupPage() {
  const { store: s } = await requireStore({ next: "/store/setup" });
  const store = await db.store.findUniqueOrThrow({ where: { id: s.id } });
  if (store.status === "LIVE" || store.status === "PAUSED") redirect("/store");
  const steps = await setupSteps(db, store.id);
  const done = steps.filter((x) => x.done).length;
  const lastReview = await db.reviewItem.findFirst({
    where: { kind: "STORE", refId: store.id },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <PageTitle
        title="Get your store live"
        sub={`${done} of ${steps.length} done. We review every store before it goes live, usually within a day.`}
      />
      {store.status === "IN_REVIEW" && (
        <Notice tone="ok">
          Your store is in review. We&apos;ll message you on WhatsApp when it&apos;s live.
        </Notice>
      )}
      {store.status === "SUSPENDED" && (
        <Notice tone="error">
          This store wasn&apos;t approved{lastReview?.note ? `: ${lastReview.note}` : "."} Contact
          Loop on WhatsApp.
        </Notice>
      )}
      {store.status === "SETTING_UP" && lastReview?.status === "CHANGES_ASKED" && (
        <Notice tone="warn">
          We asked for changes: {lastReview.note}. Update your store and send it again.
        </Notice>
      )}
      <Card className="flex flex-col gap-4">
        <Progress value={done} max={steps.length} />
        <ol className="divide-mint-line flex flex-col divide-y">
          {steps.map((step, i) => (
            <li key={step.key} className="flex items-center gap-4 py-4">
              <span
                className={
                  step.done
                    ? "bg-emerald flex size-8 shrink-0 items-center justify-center rounded-full text-sm text-white"
                    : "border-mint-edge text-muted flex size-8 shrink-0 items-center justify-center rounded-full border text-sm"
                }
                aria-hidden
              >
                {step.done ? "✓" : i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{step.title}</p>
                <p className="text-muted text-sm">{step.hint}</p>
              </div>
              {!step.done && store.status === "SETTING_UP" && step.key !== "business" && (
                <Link href={step.href} className="text-sm font-medium">
                  Start
                </Link>
              )}
              <span className="sr-only">{step.done ? "Done" : "To do"}</span>
            </li>
          ))}
        </ol>
      </Card>

      <Card id="business" className="flex scroll-mt-6 flex-col gap-4">
        <h2 className="text-lg font-medium">Business details</h2>
        <ActionForm action={businessAction} className="grid gap-4 sm:grid-cols-2">
          <Field label="Email for receipts" htmlFor="invoiceEmail">
            <Input
              id="invoiceEmail"
              name="invoiceEmail"
              type="email"
              defaultValue={store.invoiceEmail ?? ""}
            />
            <FieldError name="invoiceEmail" />
          </Field>
          <Field label="Commercial registration number" htmlFor="registrationNo" optional>
            <Input
              id="registrationNo"
              name="registrationNo"
              defaultValue={store.registrationNo ?? ""}
              maxLength={40}
            />
          </Field>
          <div className="sm:col-span-2">
            <SubmitButton variant="secondary">Save details</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      {store.status === "SETTING_UP" && (
        <Card className="bg-mint flex flex-col items-start gap-3">
          <h2 className="text-lg font-medium">Ready?</h2>
          <p className="text-muted text-[15px]">
            We check your page, photos and perk together. Once approved, add credit on the Balance
            page and your perk goes live.
          </p>
          <ActionForm action={submitStoreAction}>
            <SubmitButton disabled={done < steps.length}>Send for review</SubmitButton>
          </ActionForm>
        </Card>
      )}
    </>
  );
}
