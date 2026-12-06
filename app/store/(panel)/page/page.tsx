import type { Metadata } from "next";
import Link from "next/link";
import { profileAction, removePhotoAction } from "@/app/actions/store";
import { PhotoUpload } from "@/components/photo-upload";
import { ActionForm, CountedTextarea, FieldError, SubmitButton } from "@/components/forms";
import { Chip, Field, Input, Notice } from "@/components/ui";
import { requireStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { isPostLaunch, MAX_GALLERY } from "@/lib/stores/content";

export const metadata: Metadata = { title: "Store page" };

const PHOTO_STATUS: Record<string, { tone: "green" | "amber" | "red" | "grey"; label: string }> = {
  APPROVED: { tone: "green", label: "Live" },
  WAITING: { tone: "amber", label: "In review" },
  DRAFT: { tone: "grey", label: "Not sent yet" },
  CHANGES_ASKED: { tone: "red", label: "Not approved" },
  REJECTED: { tone: "red", label: "Not approved" },
};

/** Board 9 · Store: my profile. */
export default async function StorePageEditor() {
  const { store: s } = await requireStore({ next: "/store/page" });
  const store = await db.store.findUniqueOrThrow({
    where: { id: s.id },
    include: {
      profile: true,
      photos: {
        where: { reviewStatus: { not: "REJECTED" } },
        orderBy: [{ kind: "asc" }, { position: "asc" }],
      },
    },
  });
  const post = isPostLaunch(store);
  const p = store.profile;
  // After launch, show the pending edit (if any) in the form, so the owner edits their latest version.
  const pending = (p?.pendingJson ?? null) as Record<string, string | null> | null;
  const v = (
    k: "about" | "area" | "website" | "instagram" | "tiktok" | "whatsapp" | "address" | "hours",
  ) => (pending ? pending[k] : p?.[k]) ?? "";
  const logo = store.photos.filter((x) => x.kind === "LOGO");
  const cover = store.photos.filter((x) => x.kind === "COVER");
  const gallery = store.photos.filter((x) => x.kind === "GALLERY");

  const live = (xs: typeof logo) => xs.find((x) => x.reviewStatus === "APPROVED") ?? xs[0];
  const logoNow = live(logo);
  const coverNow = live(cover);
  const upIcon = (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 16V4M7 9l5-5 5 5M4 20h16" />
    </svg>
  );

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-[28px] leading-tight font-medium">My profile</h1>
        {(store.status === "LIVE" || store.status === "PAUSED") && (
          <Link href={`/s/${store.slug}`} target="_blank" className="underline underline-offset-4">
            Preview
          </Link>
        )}
      </div>
      {post && p?.reviewStatus !== "CHANGES_ASKED" && (
        <Notice tone="warn">
          {p?.reviewStatus === "WAITING"
            ? "Your latest edit is in review. Your current page stays up meanwhile."
            : "Changes are checked by Loop before they go live, usually within a day."}
        </Notice>
      )}
      {p?.reviewStatus === "CHANGES_ASKED" && (
        <Notice tone="error">
          We didn&apos;t approve your last edit. Check the WhatsApp message for why.
        </Notice>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-medium">Cover and logo</h2>
        <div className="relative">
          <PhotoUpload
            kind="COVER"
            label={
              <>
                {upIcon} {coverNow ? "Change cover photo" : "Upload cover photo"}
              </>
            }
            className="h-[112px] bg-white"
            rowClassName="min-h-12 pl-[100px]"
          >
            {coverNow && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={coverNow.url} alt="" className="absolute inset-0 size-full object-cover" />
            )}
          </PhotoUpload>
        </div>
        <div className="-mt-12 ml-4 flex w-fit items-end gap-3 rounded-[14px] bg-white p-1">
          <PhotoUpload
            kind="LOGO"
            label={<span className="text-[13px]">{logoNow ? "Change" : "Logo"}</span>}
            className="bg-mint size-[68px] rounded-xl"
          >
            {logoNow && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoNow.url} alt="" className="absolute inset-0 size-full object-cover" />
            )}
          </PhotoUpload>
        </div>
        <PhotoStates photos={[...cover, ...logo]} />
        <p className="text-muted text-[13px]">
          JPG, PNG or WebP, up to 5 MB. Logo square (400 × 400 or more), cover wide (1600 × 600). We
          remove hidden data such as location.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] font-medium">Gallery (up to {MAX_GALLERY} photos)</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {gallery.map((ph) => (
            <figure key={ph.id} className="flex flex-col gap-1">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ph.url} alt="" className="aspect-square w-full rounded-xl object-cover" />
              <figcaption className="flex items-center justify-between gap-1">
                <Chip tone={PHOTO_STATUS[ph.reviewStatus].tone}>
                  {PHOTO_STATUS[ph.reviewStatus].label}
                </Chip>
                <RemovePhoto id={ph.id} />
              </figcaption>
            </figure>
          ))}
          {gallery.length < MAX_GALLERY && (
            <PhotoUpload
              kind="GALLERY"
              label={<span className="text-3xl leading-none">+</span>}
              className="aspect-square bg-white"
            >
              <span className="sr-only">Add a gallery photo</span>
            </PhotoUpload>
          )}
        </div>
      </section>

      <ActionForm action={profileAction} className="flex flex-col gap-4">
        <Field label="About your store" htmlFor="about">
          <CountedTextarea
            id="about"
            name="about"
            max={240}
            defaultValue={v("about")}
            placeholder="What you sell and who it's for"
          />
          <FieldError name="about" />
        </Field>
        <Field label="Area" htmlFor="area">
          <Input
            id="area"
            name="area"
            defaultValue={v("area")}
            placeholder="e.g. Hamra, Beirut"
            maxLength={60}
          />
        </Field>
        <Field label="Address" htmlFor="address" optional>
          <Input id="address" name="address" defaultValue={v("address")} maxLength={200} />
        </Field>
        <Field label="Opening hours" htmlFor="hours" optional>
          <Input
            id="hours"
            name="hours"
            defaultValue={v("hours")}
            placeholder="Mon–Sat, 10:00–20:00"
            maxLength={120}
          />
        </Field>
        <fieldset className="flex flex-col gap-2.5">
          <legend className="mb-2 text-sm font-medium">Links</legend>
          <Input
            aria-label="Website"
            id="website"
            name="website"
            defaultValue={v("website")}
            placeholder="Website, e.g. yourstore.com"
            maxLength={200}
          />
          <Input
            aria-label="Instagram"
            id="instagram"
            name="instagram"
            defaultValue={v("instagram")}
            placeholder="Instagram @handle"
            maxLength={60}
          />
          <Input
            aria-label="TikTok"
            id="tiktok"
            name="tiktok"
            defaultValue={v("tiktok")}
            placeholder="TikTok @handle"
            maxLength={60}
          />
          <Input
            aria-label="WhatsApp"
            id="whatsapp"
            name="whatsapp"
            defaultValue={v("whatsapp")}
            placeholder="WhatsApp +961"
            maxLength={30}
          />
        </fieldset>
        <SubmitButton full size="lg">
          {post ? "Submit for review" : "Save"}
        </SubmitButton>
      </ActionForm>
    </div>
  );
}

function PhotoStates({ photos }: { photos: { id: string; kind: string; reviewStatus: string }[] }) {
  const shown = photos.filter(
    (ph) => ph.reviewStatus !== "APPROVED" || photos.filter((x) => x.kind === ph.kind).length > 1,
  );
  if (!shown.length) return null;
  return (
    <ul className="flex flex-col gap-1.5">
      {shown.map((ph) => (
        <li key={ph.id} className="flex items-center justify-between gap-3 text-sm">
          <span>
            {ph.kind === "LOGO" ? "Logo" : "Cover"}:{" "}
            <Chip tone={PHOTO_STATUS[ph.reviewStatus].tone}>
              {PHOTO_STATUS[ph.reviewStatus].label}
            </Chip>
          </span>
          <RemovePhoto id={ph.id} />
        </li>
      ))}
    </ul>
  );
}

function RemovePhoto({ id }: { id: string }) {
  return (
    <ActionForm action={removePhotoAction} showOk={false}>
      <input type="hidden" name="photoId" value={id} />
      <button className="text-chip-red text-xs underline">Remove</button>
    </ActionForm>
  );
}
