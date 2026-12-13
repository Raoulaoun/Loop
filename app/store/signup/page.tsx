import type { Metadata } from "next";
import Link from "next/link";
import { storeSignupAction } from "@/app/actions/auth";
import { AuthShell, PhoneInput, SignedInAs } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { LogoPicker } from "@/components/logo-picker";
import { Field, Input, Notice, Select } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { cleanSrc } from "@/lib/members/source";
import { getPending, srcCookie } from "@/lib/pending";
import { PERK_EXPLAINER } from "@/lib/stores/signup";

export const metadata: Metadata = { title: "Create your store" };

const one = (v: string | string[] | undefined) => [v].flat()[0] ?? "";

/** Store sign-up: one short page, then a WhatsApp code, then the store panel. */
export default async function StoreSignupPage({ searchParams }: PageProps<"/store/signup">) {
  const sp = await searchParams;
  const [user, categories, pending] = await Promise.all([
    getCurrentUser(),
    db.category.findMany({ orderBy: { name: "asc" } }),
    getPending(),
  ]);
  const owned = user?.stores.filter((s) => s.role === "STORE_OWNER") ?? [];
  // "Change number" from the code screen: the same store, waiting for its code.
  const waiting =
    one(sp.change) && pending?.purpose === "store" && pending.store
      ? await db.store.findFirst({
          where: { id: pending.store.storeId, status: "UNVERIFIED" },
          include: { profile: true },
        })
      : null;
  const link = waiting
    ? (waiting.profile?.website ??
      (waiting.profile?.instagram ? `@${waiting.profile.instagram}` : ""))
    : one(sp.link);
  // Sign-up source (?src= here, or kept from the first landing page): saved on the store.
  const src = cleanSrc(one(sp.src)) ?? (waiting ? null : cleanSrc(await srcCookie()));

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
      <h1 className="text-[28px] leading-tight font-medium">
        {waiting ? "Change your number" : "Create your store"}
      </h1>
      <p className="text-muted mt-2 mb-6 text-[15px]">
        {waiting
          ? "Fix the number and we'll send a new code."
          : "Takes a minute. We confirm your number on WhatsApp, then you're in your store panel."}
      </p>
      {user && (
        <SignedInAs
          name={user.name}
          phone={user.phone}
          next="/store/signup"
          what="The store will use this account and its WhatsApp number."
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
        {waiting && <input type="hidden" name="replaceId" value={waiting.id} />}
        {src && <input type="hidden" name="src" value={src} />}
        <Field label="Store name" htmlFor="storeName">
          <Input
            id="storeName"
            name="storeName"
            defaultValue={waiting?.name ?? one(sp.storeName)}
            maxLength={60}
            autoComplete="organization"
            required
          />
          <FieldError name="storeName" />
        </Field>
        <Field label="Category" htmlFor="categoryId">
          <Select
            id="categoryId"
            name="categoryId"
            defaultValue={waiting?.categoryId ?? one(sp.categoryId)}
            required
          >
            <option value="" disabled>
              Pick one
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <FieldError name="categoryId" />
        </Field>
        {!user && <PhoneInput autoFocus={!!waiting} defaultValue={waiting ? "" : one(sp.phone)} />}
        <LogoPicker />
        <Field label="Instagram or website" htmlFor="link" optional>
          <Input
            id="link"
            name="link"
            placeholder="@yourstore or yourstore.com"
            defaultValue={link}
            maxLength={200}
            autoCapitalize="none"
          />
        </Field>
        <details className="text-[15px]" open={!!one(sp.code)}>
          <summary className="text-emerald cursor-pointer">Have a partner code?</summary>
          <Field
            label="Partner code"
            htmlFor="introducerCode"
            optional
            hint="From the agency or person who told you about Loop."
          >
            <Input
              id="introducerCode"
              name="introducerCode"
              defaultValue={waiting?.introducerCode ?? one(sp.code)}
              autoCapitalize="characters"
              maxLength={20}
            />
          </Field>
        </details>
        <p className="bg-panel text-muted rounded-xl px-4 py-3 text-[15px]">
          Next you add a perk. {PERK_EXPLAINER}
        </p>
        <SubmitButton full pendingText="Creating…">
          {waiting ? "Send a new code" : "Create my store"}
        </SubmitButton>
        <p className="text-muted text-center text-[13px]">
          By creating your store you agree to the <Link href="/terms#partners">partner terms</Link>,
          including contacting members one to one and only about your own offers.
        </p>
      </ActionForm>
    </AuthShell>
  );
}
