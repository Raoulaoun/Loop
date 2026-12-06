import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/components/shells";
import { ButtonLink } from "@/components/ui";

/** 404 with the site header, so nobody is stranded on a bare page. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="flex flex-1 flex-col items-center justify-center px-5 py-24 text-center">
        <p className="text-emerald text-sm font-medium">404</p>
        <h1 className="mt-2 text-[34px] leading-tight font-medium">
          We couldn&apos;t find that page
        </h1>
        <p className="text-muted mt-3 max-w-md text-[17px]">
          The link may be old, or the store may not be on Loop any more.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <ButtonLink href="/" size="lg">
            Go to the home page
          </ButtonLink>
          <ButtonLink href="/perks" variant="secondary" size="lg">
            See the perks
          </ButtonLink>
        </div>
        <p className="text-muted mt-6 text-sm">
          Own a store? <Link href="/for-stores">Loop for stores</Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
