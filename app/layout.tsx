import type { Metadata, Viewport } from "next";
import { Rubik } from "next/font/google";
import { DemoBar } from "@/components/demo";
import { JoinedWelcome } from "@/components/join";
import { MetaPixel } from "@/components/meta-pixel";
import "./globals.css";

// Every page renders per request (Cache Components is off; see next.config.ts).
export const dynamic = "force-dynamic";

const rubik = Rubik({
  variable: "--font-rubik",
  subsets: ["latin", "arabic"],
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: "Loop", template: "%s · Loop" },
  description: "Free perks at stores across Lebanon. Get in the Loop.",
};

export const viewport: Viewport = {
  themeColor: "#0F6B5C",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${rubik.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <DemoBar />
        {children}
        <JoinedWelcome />
        {process.env.META_PIXEL_ID && <MetaPixel id={process.env.META_PIXEL_ID} />}
      </body>
    </html>
  );
}
