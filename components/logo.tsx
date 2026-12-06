// The Loop wordmark: the design's own SVG files in public/brand. Each file paints the
// rings' interlock gaps in its background colour, so pick the tone that matches.
type Tone = "onEmerald" | "onWhite" | "onInk";
const FILES: Record<Tone, string> = {
  onEmerald: "/brand/logo-on-emerald.svg",
  onWhite: "/brand/logo-on-white.svg",
  onInk: "/brand/logo-on-ink.svg",
};

export function Logo({
  tone = "onWhite",
  className = "h-8 w-auto",
}: {
  tone?: Tone;
  className?: string;
}) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={FILES[tone]} alt="Loop" width={97} height={61} className={className} />;
}
