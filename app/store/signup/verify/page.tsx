import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthShell, VerifyStep } from "@/components/auth";
import { getPending } from "@/lib/pending";

export const metadata: Metadata = { title: "Verify your number" };

export default async function VerifyPage() {
  const pending = await getPending();
  if (!pending || pending.purpose !== "store") redirect("/store/signup");
  return (
    <AuthShell back="/store/signup?change=1">
      <VerifyStep
        pending={pending}
        back="/store/signup?change=1"
        changeLabel="Change number"
        resendAfter={30}
      />
    </AuthShell>
  );
}
