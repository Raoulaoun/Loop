"use client";

import { CopyButton, useFormResult } from "./forms";

/** After an action that returns data.key or data.url: show it with a Copy button. */
export function FormResultCopy({ field }: { field: "key" | "url" }) {
  const state = useFormResult();
  const value = state.status === "ok" ? state.data?.[field] : undefined;
  if (typeof value !== "string") return null;
  return (
    <div className="bg-panel flex items-center gap-3 rounded-xl px-4 py-3">
      <code className="min-w-0 flex-1 truncate text-sm">{value}</code>
      <CopyButton text={value} />
    </div>
  );
}
