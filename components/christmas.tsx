import type { ChristmasWindow } from "@/lib/christmas";
import { phaseOf } from "@/lib/christmas";
import { Notice } from "./ui";

/** Store panel banner, shown only while the Christmas window is open. */
export function ChristmasBanner({ w, now }: { w: ChristmasWindow; now: Date }) {
  if (phaseOf(w, now) !== "during") return null;
  return (
    <Notice tone="ok">
      <strong className="font-medium">Christmas launch:</strong> every lead is free until{" "}
      {w.lastLabel}. After that, leads use your prepaid credit.
    </Notice>
  );
}
