import { RECEIPT_OPTIONS } from "@/lib/stores/signup";
import type { ReceiptChannel } from "@/lib/generated/prisma/client";
import { FieldError } from "./forms";
import { Field, Input, Pills } from "./ui";

/**
 * "Receipts by: WhatsApp or Email". The email box only shows once Email is picked
 * (pure CSS, so it works before any JavaScript loads).
 */
export function ReceiptsChoice({
  emailName,
  email,
  value = "WHATSAPP",
}: {
  emailName: string;
  email?: string | null;
  value?: ReceiptChannel;
}) {
  return (
    <div className="group flex flex-col gap-4 sm:col-span-2">
      <Field label="Send my top-up receipts by" hint="On WhatsApp they go to the store's number.">
        <Pills name="receiptsBy" options={RECEIPT_OPTIONS} defaultValue={value} />
        <FieldError name="receiptsBy" />
      </Field>
      <div className="hidden group-has-[input[value=EMAIL]:checked]:block">
        <Field label="Email for receipts" htmlFor={emailName}>
          <Input
            id={emailName}
            name={emailName}
            type="email"
            autoComplete="email"
            defaultValue={email ?? ""}
          />
          <FieldError name={emailName} />
        </Field>
      </div>
    </div>
  );
}
