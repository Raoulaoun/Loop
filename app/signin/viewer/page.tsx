import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { viewerSignInAction } from "@/app/actions/auth";
import { AuthShell } from "@/components/auth";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Field, Input } from "@/components/ui";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { safeNext } from "@/lib/pending";

export const metadata: Metadata = { title: "Viewer sign-in", robots: { index: false } };

/** Username and password, for read-only viewer accounts such as the stats bot (lib/auth/password.ts). */
export default async function ViewerSignInPage({ searchParams }: PageProps<"/signin/viewer">) {
  const next = safeNext([(await searchParams).next].flat()[0]);
  const user = await getCurrentUser();
  if (user) redirect(next ?? homeFor(user));
  return (
    <AuthShell back="/signin">
      <h1 className="text-[28px] leading-tight font-medium">Viewer sign-in</h1>
      <p className="text-muted mt-2 mb-6 text-[16px]">
        For read-only viewer accounts. Everyone else signs in with their WhatsApp number.
      </p>
      <ActionForm action={viewerSignInAction} className="flex flex-col gap-4">
        <Field label="Username" htmlFor="login">
          <Input id="login" name="login" autoComplete="username" autoCapitalize="none" required />
          <FieldError name="login" />
        </Field>
        <Field label="Password" htmlFor="password">
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </Field>
        {next && <input type="hidden" name="next" value={next} />}
        <SubmitButton full pendingText="Signing in…">
          Sign in
        </SubmitButton>
      </ActionForm>
      <p className="text-muted mt-6 text-center text-sm">
        <Link href="/signin">Sign in with WhatsApp instead</Link>
      </p>
    </AuthShell>
  );
}
