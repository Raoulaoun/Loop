import type { Metadata } from "next";
import Link from "next/link";
import { photoAction, profileAction, removePhotoAction } from "@/app/actions/store";
import { ActionForm, CountedTextarea, FieldError, SubmitButton } from "@/components/forms";
import { Card, Chip, Field, Input, Notice, PageTitle } from "@/components/ui";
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

  return (
    <>
      <PageTitle
        title="Store page"
        sub={
          post
            ? "Changes are reviewed before they show. Your current page stays up meanwhile."
            : "What members see when they open your store."
        }
        action={
          store.status === "LIVE" || store.status === "PAUSED" ? (
            <Link href={`/s/${store.slug}`} target="_blank">
              View your page ↗
            </Link>
          ) : undefined
        }
      />
      {p?.reviewStatus === "WAITING" && post && (
        <Notice tone="warn">Your latest edit is in review.</Notice>
      )}
      {p?.reviewStatus === "CHANGES_ASKED" && (
        <Notice tone="error">
          We didn&apos;t approve your last edit. Check the WhatsApp message for why.
        </Notice>
      )}

      <Card>
        <ActionForm action={profileAction} className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Field
              label="About your store"
              htmlFor="about"
              hint="What you sell and why people love it."
            >
              <CountedTextarea id="about" name="about" max={240} defaultValue={v("about")} />
              <FieldError name="about" />
            </Field>
          </div>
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
          <Field label="Website" htmlFor="website" optional>
            <Input
              id="website"
              name="website"
              defaultValue={v("website")}
              placeholder="yourstore.com"
              maxLength={200}
            />
          </Field>
          <Field label="Instagram" htmlFor="instagram" optional>
            <Input
              id="instagram"
              name="instagram"
              defaultValue={v("instagram")}
              placeholder="@yourstore"
              maxLength={60}
            />
          </Field>
          <Field label="TikTok" htmlFor="tiktok" optional>
            <Input
              id="tiktok"
              name="tiktok"
              defaultValue={v("tiktok")}
              placeholder="@yourstore"
              maxLength={60}
            />
          </Field>
          <Field label="Opening hours" htmlFor="hours" optional>
            <Input
              id="hours"
              name="hours"
              defaultValue={v("hours")}
              placeholder="Mon–Sat 10:00–20:00"
              maxLength={120}
            />
          </Field>
          <div className="md:col-span-2">
            <SubmitButton>{post ? "Send for review" : "Save"}</SubmitButton>
          </div>
        </ActionForm>
      </Card>

      <Card id="photos" className="flex scroll-mt-6 flex-col gap-6">
        <div>
          <h2 className="text-lg font-medium">Photos</h2>
          <p className="text-muted text-sm">
            JPG, PNG or WebP, up to 5 MB. We resize them and remove hidden data such as location.
          </p>
        </div>
        {(
          [
            ["LOGO", "Logo", "Square, at least 400 × 400.", logo],
            ["COVER", "Cover photo", "Wide, at least 1600 × 600.", cover],
            [
              "GALLERY",
              `Gallery (up to ${MAX_GALLERY})`,
              "Your products, your shop, your team.",
              gallery,
            ],
          ] as const
        ).map(([kind, label, hint, photos]) => (
          <section
            key={kind}
            className="border-mint-line flex flex-col gap-3 border-t pt-5 first:border-0 first:pt-0"
          >
            <div>
              <h3 className="font-medium">{label}</h3>
              <p className="text-muted text-sm">{hint}</p>
            </div>
            {photos.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {photos.map((ph) => (
                  <figure key={ph.id} className="flex w-36 flex-col gap-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={ph.url}
                      alt=""
                      className={
                        kind === "LOGO"
                          ? "border-mint-line size-36 rounded-2xl border object-cover"
                          : "border-mint-line h-24 w-36 rounded-xl border object-cover"
                      }
                    />
                    <figcaption className="flex items-center justify-between gap-2">
                      <Chip tone={PHOTO_STATUS[ph.reviewStatus].tone}>
                        {PHOTO_STATUS[ph.reviewStatus].label}
                      </Chip>
                      <ActionForm action={removePhotoAction} showOk={false}>
                        <input type="hidden" name="photoId" value={ph.id} />
                        <button className="text-chip-red text-xs underline">Remove</button>
                      </ActionForm>
                    </figcaption>
                  </figure>
                ))}
              </div>
            )}
            {(kind !== "GALLERY" || gallery.length < MAX_GALLERY) && (
              <ActionForm
                action={photoAction}
                resetOnSuccess
                className="flex flex-wrap items-center gap-3"
              >
                <input type="hidden" name="kind" value={kind} />
                <input
                  type="file"
                  name="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="file:border-emerald file:text-emerald text-sm file:mr-3 file:min-h-10 file:rounded-xl file:border file:bg-white file:px-3.5 file:text-sm file:font-medium"
                  aria-label={`Upload ${label.toLowerCase()}`}
                />
                <SubmitButton variant="secondary" size="sm" pendingText="Uploading…">
                  Upload
                </SubmitButton>
                <FieldError name="file" />
              </ActionForm>
            )}
          </section>
        ))}
      </Card>
    </>
  );
}
