import type { ReactNode } from "react";
import { SiteFooter, SiteHeader } from "./shells";

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: ReactNode;
}) {
  return (
    <>
      <SiteHeader />
      <main className="flex-1">
        <article className="mx-auto flex max-w-3xl flex-col gap-4 px-5 py-12 text-[15px] leading-relaxed [&_h2]:mt-6 [&_h2]:text-xl [&_h2]:font-medium [&_li]:ml-5 [&_li]:list-disc">
          <h1 className="text-3xl font-medium">{title}</h1>
          <p className="text-muted text-sm">Last updated {updated}</p>
          <p className="bg-mint rounded-xl p-4 text-sm">
            Draft for launch. This text describes how the product works today; have it reviewed by a
            lawyer before going live.
          </p>
          {children}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
