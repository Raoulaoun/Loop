import { publishAgentStoreAction } from "@/app/actions/admin";
import { ActionForm, FieldError, SubmitButton } from "@/components/forms";
import { Card, Checkbox, Chip, DefinitionRow, SectionTitle } from "@/components/ui";
import { reviewStage } from "@/lib/agents/stores";
import { db } from "@/lib/db";
import { formatPhone } from "@/lib/phone";
import { SETUP_INCLUDE, stepsFor } from "@/lib/stores/setup";
import { formatDate, formatDateTime } from "@/lib/time";

export const STAGE_LABEL: Record<
  string,
  [tone: "green" | "amber" | "grey" | "blue" | "red", string]
> = {
  draft: ["blue", "Draft from agent"],
  agent_confirmed_awaiting_publish: ["amber", "Agent-confirmed, awaiting publish"],
  agent_not_qualified: ["red", "Agent: not qualified"],
  in_review_queue: ["amber", "In review queue"],
  setting_up: ["blue", "Setting up"],
  number_not_confirmed: ["grey", "Number not confirmed"],
  live: ["green", "Live"],
  suspended: ["red", "Suspended"],
};

type Check = { item: string; passed: boolean; note?: string };

/** Admin store page: a store made by an agent from its DM, the agents' reviews, and Publish. */
export async function AgentCard({ storeId, viewer }: { storeId: string; viewer: boolean }) {
  const store = await db.store.findUnique({
    where: { id: storeId },
    include: {
      ...SETUP_INCLUDE,
      intake: true,
      users: {
        where: { role: "STORE_OWNER" },
        select: { userId: true, user: { select: { verifiedAt: true } } },
      },
      agentReviews: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!store || (!store.intake && store.agentReviews.length === 0)) return null;
  const now = new Date();
  const stage = reviewStage(store);
  const [tone, label] = STAGE_LABEL[stage] ?? ["grey", stage];
  const pending = ["UNVERIFIED", "SETTING_UP", "IN_REVIEW"].includes(store.status);
  const missing = stepsFor(store).filter((s) => !s.done && s.key !== "account");
  const owner = store.users.length > 0;
  const logo = store.photos.find((p) => p.kind === "LOGO");
  const gallery = store.photos.filter((p) => p.kind === "GALLERY");

  return (
    <Card className="flex flex-col gap-4">
      <SectionTitle action={<Chip tone={tone}>{label}</Chip>}>
        {store.intake ? "Created by agent" : "Agent reviews"}
      </SectionTitle>
      {store.intake && (
        <div className="flex flex-col">
          <DefinitionRow label="Agent">{store.intake.agent}</DefinitionRow>
          <DefinitionRow label="From (DM source)">{store.intake.dmSource}</DefinitionRow>
          <DefinitionRow label="Agreed to be listed">
            {formatDate(store.intake.consentAt, now)}
          </DefinitionRow>
          <DefinitionRow label="Owner">
            {`${
              !owner
                ? "No account yet"
                : store.users.some((u) => u.user.verifiedAt)
                  ? "Account made; the owner has signed in"
                  : "Account made; the owner hasn't signed in yet"
            }${viewer || !store.signupPhone ? "" : ` · signs in with ${formatPhone(store.signupPhone)}`}`}
          </DefinitionRow>
          <div className="border-mint-line border-b py-3 text-[15px]">
            <p>Offer as the store wrote it</p>
            <p className="text-muted mt-1 whitespace-pre-line">{store.intake.offerText}</p>
          </div>
          {store.intake.orderNote && (
            <div className="border-mint-line border-b py-3 text-[15px]">
              <p>How customers order</p>
              <p className="text-muted mt-1 whitespace-pre-line">{store.intake.orderNote}</p>
            </div>
          )}
          {store.profile?.about && (
            <div className="border-mint-line border-b py-3 text-[15px]">
              <p>About</p>
              <p className="text-muted mt-1">{store.profile.about}</p>
            </div>
          )}
          {(logo || gallery.length > 0) && (
            <div className="flex flex-wrap gap-2 py-3">
              {[logo, ...gallery].filter(Boolean).map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={p!.id}
                  src={p!.url}
                  alt={p!.kind === "LOGO" ? "Logo" : "Photo"}
                  className="border-mint-line size-20 rounded-lg border object-cover"
                />
              ))}
            </div>
          )}
        </div>
      )}

      {store.agentReviews.length > 0 && (
        <div className="flex flex-col gap-3">
          {store.agentReviews.map((r) => {
            const checks = (Array.isArray(r.checklist) ? r.checklist : []) as Check[];
            return (
              <div key={r.id} className="bg-mint rounded-xl p-3 text-sm">
                <p>
                  <Chip tone={r.result === "qualified" ? "green" : "red"}>
                    {r.result === "qualified" ? "Qualified" : "Not qualified"}
                  </Chip>{" "}
                  {r.agent} · {formatDateTime(r.createdAt)}
                </p>
                <p className="mt-1">{r.reason}</p>
                <details className="mt-1">
                  <summary className="text-muted cursor-pointer">
                    Checklist ({checks.filter((c) => c.passed).length}/{checks.length} passed)
                  </summary>
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {checks.map((c, i) => (
                      <li key={i}>
                        {c.passed ? "✓" : "✗"} {c.item}
                        {c.note ? <span className="text-muted"> — {c.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            );
          })}
        </div>
      )}

      {store.intake && pending && !viewer && (
        <ActionForm action={publishAgentStoreAction} className="flex flex-col gap-3">
          <input type="hidden" name="storeId" value={store.id} />
          {missing.length > 0 && (
            <p className="text-sm">
              Before it can go live it still needs:{" "}
              {missing.map((m) => m.title.toLowerCase()).join(", ")}. The owner can add these after
              signing in.
            </p>
          )}
          {!owner && store.status === "UNVERIFIED" && (
            <Checkbox
              name="numberConfirmed"
              label={`I confirmed ${store.signupPhone ? formatPhone(store.signupPhone) : "the number"} is the store's WhatsApp`}
              hint="Needed while the owner hasn't signed in with it. Leads go to the owner once they sign in."
            />
          )}
          <FieldError name="numberConfirmed" />
          <Checkbox name="foundingCredit" label="Add the founding credit" defaultChecked />
          <div>
            <SubmitButton disabled={missing.length > 0}>Publish</SubmitButton>
          </div>
        </ActionForm>
      )}
    </Card>
  );
}
