"use client";

import { useState, type ReactNode } from "react";
import { photoAction } from "@/app/actions/store";
import { ActionForm, FieldError, SubmitButton } from "./forms";
import { cx } from "./ui";

/**
 * A dashed upload area (board 9): tap to pick a photo, then Upload. `children` is the
 * current photo or placeholder shown inside.
 */
export function PhotoUpload({
  kind,
  label,
  className,
  rowClassName,
  children,
}: {
  rowClassName?: string;
  kind: "LOGO" | "COVER" | "GALLERY";
  label: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const [name, setName] = useState("");
  return (
    <ActionForm action={photoAction} resetOnSuccess className="flex flex-col gap-2">
      <input type="hidden" name="kind" value={kind} />
      <label
        className={cx(
          "border-mint-edge text-emerald hover:bg-mint relative flex cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-2xl border border-dashed text-[15px]",
          className,
        )}
      >
        {children}
        <span className="relative flex items-center gap-2 rounded-lg bg-white/90 px-2 py-1">
          {label}
        </span>
        <input
          type="file"
          name="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => setName(e.target.files?.[0]?.name ?? "")}
        />
      </label>
      {name && (
        <div className={cx("flex items-center gap-3", rowClassName)}>
          <span className="text-muted min-w-0 flex-1 truncate text-sm">{name}</span>
          <SubmitButton variant="secondary" size="sm" pendingText="Uploading…">
            Upload
          </SubmitButton>
        </div>
      )}
      <FieldError name="file" />
    </ActionForm>
  );
}
