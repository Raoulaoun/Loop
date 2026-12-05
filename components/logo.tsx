// The Loop wordmark (from the logo artifact): "l", two interlocking rings, "p", one stroke weight.
type Tone = "onEmerald" | "onWhite" | "onInk";
const TONES: Record<Tone, { main: string; ring: string; bg: string }> = {
  onEmerald: { main: "#FFFFFF", ring: "#C6F05A", bg: "#0F6B5C" },
  onWhite: { main: "#10231F", ring: "#0F6B5C", bg: "#FFFFFF" },
  onInk: { main: "#E3F5EF", ring: "#C6F05A", bg: "#10231F" },
};

export function Logo({
  tone = "onWhite",
  className = "h-8 w-auto",
}: {
  tone?: Tone;
  className?: string;
}) {
  const t = TONES[tone];
  return (
    <svg viewBox="0 0 97 61" className={className} role="img" aria-label="Loop">
      <g fill="none" strokeLinecap="round" strokeWidth="5">
        <line x1="6" y1="4" x2="6" y2="42" stroke={t.main} />
        <circle cx="29" cy="30" r="12" stroke={t.main} />
        <circle cx="45" cy="30" r="12" stroke={t.ring} />
        <path
          d="M33.10 18.72 A12 12 0 0 1 39.79 24.74"
          stroke={t.bg}
          strokeWidth="9"
          strokeLinecap="butt"
        />
        <path d="M33.10 18.72 A12 12 0 0 1 39.79 24.74" stroke={t.main} strokeLinecap="butt" />
        <path
          d="M40.90 41.28 A12 12 0 0 1 34.21 35.26"
          stroke={t.bg}
          strokeWidth="9"
          strokeLinecap="butt"
        />
        <path d="M40.90 41.28 A12 12 0 0 1 34.21 35.26" stroke={t.ring} strokeLinecap="butt" />
        <circle cx="80" cy="30" r="12" stroke={t.main} />
        <line x1="68" y1="18" x2="68" y2="56" stroke={t.main} />
      </g>
    </svg>
  );
}
