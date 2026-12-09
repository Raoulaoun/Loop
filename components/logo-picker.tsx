"use client";

import { useEffect, useState } from "react";
import { FieldError } from "./forms";

/**
 * Big tap area to pick a logo from the phone's gallery or camera, with a preview.
 * JPG, PNG or WebP only: iPhones convert HEIC photos to JPG for this list.
 */
export function LogoPicker({ name = "logo" }: { name?: string }) {
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">
        Logo <span className="text-muted font-normal">(optional)</span>
      </span>
      <label className="border-mint-edge hover:bg-mint focus-within:outline-emerald flex min-h-32 cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed bg-white p-4 focus-within:outline-2">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={preview}
            alt="Your logo"
            className="border-mint-line size-24 shrink-0 rounded-2xl border object-cover"
          />
        ) : (
          <span className="bg-mint text-emerald flex size-24 shrink-0 items-center justify-center rounded-2xl">
            <svg
              viewBox="0 0 24 24"
              className="size-9"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden
            >
              <rect x="3" y="4" width="18" height="16" rx="3" />
              <circle cx="9" cy="10" r="2" />
              <path d="m21 16-5-5-9 9" />
            </svg>
          </span>
        )}
        <span className="flex flex-col gap-1">
          <span className="text-emerald text-[16px] font-medium">
            {preview ? "Change logo" : "Tap to add your logo"}
          </span>
          <span className="text-muted text-[13px]">
            From your gallery or camera. Square works best, up to 5 MB.
          </span>
        </span>
        <input
          type="file"
          name={name}
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            setPreview(f ? URL.createObjectURL(f) : null);
          }}
        />
      </label>
      <FieldError name={name} />
    </div>
  );
}
