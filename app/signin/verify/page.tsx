import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, VerifyStep } from "@/components/auth";
import { getPending } from "@/lib/pending";

export const metadata: Metadata = { title: "Verify your number" };

export default async function VerifyPage() {
  const pending = await getPending();
  if (!pending) redirect("/signin");
  return (
    <AuthShell>
      <VerifyStep pending={pending} back="/signin" />
    </AuthShell>
  );
}
