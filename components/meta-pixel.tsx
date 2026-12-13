"use client";

import Script from "next/script";

// Meta (Facebook) pixel. Loaded only when META_PIXEL_ID is set (root layout). Events:
// PageView on load, Lead when "Get in and explore perks" is tapped on /join, and
// CompleteRegistration once the WhatsApp code is confirmed (components/join.tsx).

type Fbq = (cmd: "track" | "init", event: string, params?: Record<string, unknown>) => void;

/** Send a standard pixel event. Does nothing when the pixel isn't loaded. */
export function trackPixel(
  event: "Lead" | "CompleteRegistration",
  params?: Record<string, unknown>,
) {
  const fbq = (window as unknown as { fbq?: Fbq }).fbq;
  try {
    fbq?.("track", event, params);
  } catch {
    // A blocked or broken pixel must never stop a sign-up.
  }
}

export function MetaPixel({ id }: { id: string }) {
  if (!/^\d{5,20}$/.test(id)) return null;
  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;
n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;
t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,
document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${id}');fbq('track','PageView');`}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          alt=""
          src={`https://www.facebook.com/tr?id=${id}&ev=PageView&noscript=1`}
        />
      </noscript>
    </>
  );
}
