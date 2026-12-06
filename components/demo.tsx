import {
  demoSignInAction,
  exitDemoAction,
  removeDemoAction,
  setDemoDateAction,
} from "@/app/actions/demo";
import { AutoSubmitSelect } from "./auto-submit";
import { getChristmasWindow } from "@/lib/christmas";
import { appNow } from "@/lib/clock";
import { addDays, beirutDayKey } from "@/lib/time";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { demoEnabled } from "@/lib/demo";
import { ActionForm, SubmitButton } from "./forms";
import { buttonClass, Card, cx } from "./ui";

/** Sign-in page, demo mode only: open the demo as a member or as a store, no WhatsApp code. */
export function DemoButtons() {
  if (!demoEnabled()) return null;
  return (
    <div className="border-mint-edge mt-8 rounded-2xl border border-dashed p-4">
      <p className="font-medium">Try the demo</p>
      <p className="text-muted mt-1 text-sm">
        Sample data only. No WhatsApp code, and nothing reaches real stores or members.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <DemoButton kind="member" label="As a member" primary />
        <DemoButton kind="store" label="As a store" />
      </div>
    </div>
  );
}

function DemoButton({
  kind,
  label,
  primary,
  className,
}: {
  kind: "member" | "store";
  label: string;
  primary?: boolean;
  className?: string;
}) {
  return (
    <form action={demoSignInAction}>
      <input type="hidden" name="kind" value={kind} />
      <button className={cx(buttonClass(primary ? "primary" : "secondary", "md", true), className)}>
        {label}
      </button>
    </form>
  );
}

/** Thin bar on every page while signed in to a demo account: switch views or leave. */
export async function DemoBar() {
  if (!demoEnabled()) return null;
  const user = await getCurrentUser();
  if (!user?.demo) return null;
  const asStore = user.roles.includes("STORE_OWNER");
  const pill = "rounded-lg px-3 py-1.5 text-[13px] font-medium";
  const [w, now] = await Promise.all([getChristmasWindow(db), appNow()]);
  const today = beirutDayKey(new Date());
  const shown = beirutDayKey(now);
  const days = [
    { day: "real", label: `Real date (${today})` },
    { day: beirutDayKey(addDays(w.start, -1)), label: "Day before Christmas offer" },
    { day: beirutDayKey(addDays(w.start, 8)), label: "During Christmas offer" },
    { day: beirutDayKey(w.end), label: "Day after Christmas offer" },
  ];
  const faked = shown !== today;
  if (faked && !days.some((d) => d.day === shown)) days.push({ day: shown, label: shown });
  return (
    <div className="bg-ink sticky top-0 z-50 text-white">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-2 px-4 py-2">
        <span className="text-lime text-[13px] font-medium">
          Demo • {asStore ? "store view" : "member view"}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          <form action={setDemoDateAction} className="flex items-center gap-1.5">
            <label htmlFor="demo-day" className="text-mint-soft text-[13px]">
              {faked ? `Pretend date: ${shown}` : "Date"}
            </label>
            <AutoSubmitSelect
              id="demo-day"
              name="day"
              defaultValue={faked ? shown : "real"}
              className="bg-ink-2 rounded-lg border border-white/20 px-2 py-1.5 text-[13px] text-white"
            >
              {days.map((d) => (
                <option key={d.day} value={d.day}>
                  {d.label}
                </option>
              ))}
            </AutoSubmitSelect>
            <noscript>
              <button className={cx(pill, "text-white")}>Set</button>
            </noscript>
          </form>
          <form action={demoSignInAction}>
            <input type="hidden" name="kind" value={asStore ? "member" : "store"} />
            <button className={cx(pill, "bg-lime text-ink")}>
              Switch to {asStore ? "member" : "store"}
            </button>
          </form>
          <form action={exitDemoAction}>
            <button className={cx(pill, "text-mint-soft hover:text-white")}>Exit demo</button>
          </form>
        </div>
      </div>
    </div>
  );
}

/** Admin overview: shown while demo data exists, to turn it off cleanly. */
export async function DemoAdminCard() {
  const stores = await db.store.count({ where: { demo: true } });
  if (!stores && !demoEnabled()) return null;
  return (
    <Card className="mb-4 flex flex-col gap-2">
      <p className="font-medium">Demo mode is {demoEnabled() ? "on" : "off"}</p>
      <p className="text-muted text-sm">
        {stores
          ? "A demo store and demo accounts exist. Real members never see them, but they count in admin totals."
          : "No demo data yet. It is created the first time someone taps a demo button on the sign-in page."}{" "}
        {demoEnabled() &&
          "To end the demo, set DEMO_MODE to off on Railway, then remove the data here."}
      </p>
      {stores > 0 && (
        <ActionForm action={removeDemoAction}>
          <SubmitButton variant="secondary" pendingText="Removing…">
            Remove demo data
          </SubmitButton>
        </ActionForm>
      )}
    </Card>
  );
}
