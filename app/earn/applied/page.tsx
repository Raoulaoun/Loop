import { AuthShell } from "@/components/auth";
import { ButtonLink } from "@/components/ui";

export default function AppliedPage() {
  return (
    <AuthShell>
      <h1 className="text-2xl font-medium">Thanks, we got your application</h1>
      <p className="mt-2 text-[15px] text-muted">
        We review applications within a few days and reply on WhatsApp with your code and link.
      </p>
      <ButtonLink href="/" variant="secondary" className="mt-6" full>
        Back to Loop
      </ButtonLink>
    </AuthShell>
  );
}
