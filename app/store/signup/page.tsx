import type { Metadata } from "next";
import Link from "next/link";
import { storeSignupAction } from "@/app/actions/auth";
import { AuthShell, PhoneInput, SignedInAs, StepLabel } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Checkbox, Field, Input, Notice, Pills, Select } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { usd } from "@/lib/money";
import { SELL_TYPES } from "@/lib/stores/signup";

export const metadata: Metadata = { title: "Create your store account" };

const one = (v: string | string[] | undefined) => [v].flat()[0] ?? "";

/** Board A · Create store account. */
export default async function StoreSignupPage({ searchParams }: PageProps<"/store/signup">) {
  const sp = await searchParams;
  const [user, categories] = await Promise.all([
    getCurrentUser(),
    db.category.findMany({ orderBy: { name: "asc" } }),
  ]);
  const owned = user?.stores.filter((s) => s.role === "STORE_OWNER") ?? [];
  // Back here after "Use another number", keeping what came from /for-stores.
  const keep = new URLSearchParams();
  for (const k of ["storeName", "categoryId", "link", "code"])
    if (one(sp[k])) keep.set(k, one(sp[k]));
  const here = `/store/signup${keep.size ? `?${keep}` : ""}`;

  return (
    <AuthShell
      back="/for-stores"
      photo={{
        src: "/images/store-owner.jpg",
        position: "65% center",
        caption: (
          <>
            <p className="text-lg font-medium">New customers who asked to hear from you.</p>
            <p className="text-mint-soft mt-1 text-sm">
              Free to list. No commission on your sales. Pay only for opted-in leads.
            </p>
          </>
        ),
      }}
    >
      <StepLabel>Step 1 of 2</StepLabel>
      <h1 className="mt-1 text-[28px] leading-tight font-medium">Create your store account</h1>
      <p className="text-muted mt-2 mb-6 text-[15px]">
        Free to list. You only pay for leads, from a prepaid balance.
      </p>
      {user && (
        <SignedInAs
          name={user.name}
          phone={user.phone}
          next={here}
          what="The store will be added to this account and its WhatsApp number."
          className="mb-5"
        />
      )}
      {owned.length > 0 && (
        <Notice className="mb-5">
          You already have {owned.map((s) => s.store.name).join(", ")}.{" "}
          <Link href="/store">Open your store panel</Link>, or add another store below.
        </Notice>
      )}
      <ActionForm action={storeSignupAction} className="flex flex-col gap-4">
        <Field label="Store name" htmlFor="storeName">
          <Input
            id="storeName"
            name="storeName"
            defaultValue={one(sp.storeName)}
            maxLength={60}
            required
          />
          <FieldError name="storeName" />
        </Field>
        <Field label="Your name" htmlFor="ownerName">
          <Input
            id="ownerName"
            name="ownerName"
            defaultValue={one(sp.ownerName) || (owned.length ? (user?.name ?? "") : "")}
            maxLength={80}
            required
          />
          <FieldError name="ownerName" />
        </Field>
        {!user && <PhoneInput defaultValue={one(sp.phone)} />}
        <Field label="Email for invoices" htmlFor="email" optional>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={owned.length ? (user?.email ?? "") : ""}
          />
          <FieldError name="email" />
        </Field>
        <Field label="Category" htmlFor="categoryId" hint="Sets your price per lead.">
          <Select id="categoryId" name="categoryId" defaultValue={one(sp.categoryId)} required>
            <option value="" disabled>
              Pick one
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {usd(c.leadPriceCents)} per lead
              </option>
            ))}
          </Select>
          <FieldError name="categoryId" />
        </Field>
        <Field label="How do customers buy from you?">
          <Pills name="sellType" options={SELL_TYPES} />
          <FieldError name="sellType" />
        </Field>
        <Field label="Website or Instagram" htmlFor="link" optional>
          <Input
            id="link"
            name="link"
            placeholder="yourstore.com or @yourstore"
            defaultValue={one(sp.link)}
            maxLength={200}
          />
        </Field>
        <Field
          label="Introduced by"
          htmlFor="introducerCode"
          optional
          hint="The partner code of the agency or person who told you about Loop."
        >
          <Input
            id="introducerCode"
            name="introducerCode"
            defaultValue={one(sp.code)}
            autoCapitalize="characters"
            maxLength={20}
          />
        </Field>
        <Checkbox
          name="terms"
          label={
            <>
              I agree to the <Link href="/terms#partners">partner terms</Link>, including contacting
              members one to one and only about my own offers.
            </>
          }
        />
        <FieldError name="terms" />
        <SubmitButton full pendingText="Working…">
          {user ? "Create store" : "Send my code"}
        </SubmitButton>
      </ActionForm>
      {!user && (
        <p className="text-muted mt-6 text-center text-sm">
          Already on Loop? <Link href="/signin?next=/store/signup">Sign in first</Link>
        </p>
      )}
    </AuthShell>
  );
}
