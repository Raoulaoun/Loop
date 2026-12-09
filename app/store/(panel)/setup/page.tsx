import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { businessAction, sellTypeAction, submitStoreAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Card, Field, Input, Notice, PageTitle, Pills } from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { setupSteps } from "@/lib/stores/setup";
import { SELL_TYPES } from "@/lib/stores/signup";
import { ReceiptsChoice } from "@/components/receipts";

export const metadata: Metadata = { title: "Get your store live" };

/** Board B · Get your store live. */
export default async function SetupPage() {
  const { store: s, user } = await requireStore({ next: "/store/setup" });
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
        sub="We review every store before it goes live, usually within a day."
      />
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
      <Card id="how" className="flex scroll-mt-6 flex-col gap-4">
        <h2 className="text-lg font-medium">How do customers buy from you?</h2>
        <ActionForm action={sellTypeAction} className="flex flex-col gap-4">
          <Pills name="sellType" options={SELL_TYPES} defaultValue={store.sellType ?? undefined} />
          <FieldError name="sellType" />
          <div>
            <SubmitButton variant="secondary">Save</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      <Card id="business" className="flex scroll-mt-6 flex-col gap-4">
        <h2 className="text-lg font-medium">Business details</h2>
        <ActionForm action={businessAction} className="grid gap-4 sm:grid-cols-2">
          <ReceiptsChoice
            emailName="invoiceEmail"
            email={store.invoiceEmail}
            value={store.receiptsBy}
          />
          <Field label="Your name" htmlFor="ownerName" optional>
            <Input id="ownerName" name="ownerName" defaultValue={user.name ?? ""} maxLength={80} />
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
