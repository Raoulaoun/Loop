import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { JoinShell, JoinVerifyStep } from "@/components/auth";
import { getPending } from "@/lib/pending";

export const metadata: Metadata = { title: "Enter your code" };

export default async function JoinVerifyPage() {
  const pending = await getPending();
  if (!pending || pending.purpose !== "join") redirect("/join");
  return (
    <JoinShell>
      <JoinVerifyStep pending={pending} />
    </JoinShell>
  );
}
