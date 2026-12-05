import Image from "next/image";

// Placeholder until milestone 3 builds the landing page from the canvas.
export default function Home() {
  return (
    <main className="bg-emerald flex flex-1 flex-col items-center justify-center gap-8 px-6 text-center">
      <Image src="/brand/logo-on-emerald.svg" alt="Loop" width={220} height={138} priority />
      <p className="text-mint text-xl tracking-wide">Get in the Loop</p>
      <p className="text-mint/80 max-w-sm text-sm">
        Free perks at stores across Lebanon. Coming soon.
      </p>
    </main>
  );
}
