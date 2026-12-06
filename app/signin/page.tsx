import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions/auth";
import { AuthShell, PhoneInput } from "@/components/auth";
import { DemoButtons } from "@/components/demo";
import { ActionForm, SubmitButton } from "@/components/forms";
import { getCurrentUser, homeFor } from "@/lib/auth";
import { safeNext } from "@/lib/pending";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: PageProps<"/signin">) {
  const next = safeNext([(await searchParams).next].flat()[0]);
  const user = await getCurrentUser();
  if (user) redirect(next ?? homeFor(user));
  return (
    <AuthShell back={next ?? "/"}>
      <h1 className="text-[28px] leading-tight font-medium">Welcome back</h1>
      <p className="text-muted mt-2 mb-6 text-[16px]">
        Members, stores and partners all sign in with their WhatsApp number.
      </p>
      <ActionForm action={signInAction} className="flex flex-col gap-4">
        <PhoneInput autoFocus />
        {next && <input type="hidden" name="next" value={next} />}
        <SubmitButton full pendingText="Sending code…">
          Send my code
        </SubmitButton>
      </ActionForm>
      <p className="text-muted mt-6 text-center text-sm">
        New to Loop?{" "}
        <Link href={next ? `/join?next=${encodeURIComponent(next)}` : "/join"}>Join free</Link>
      </p>
      <DemoButtons />
    </AuthShell>
  );
}
