// Money is integer cents (USD) everywhere. These helpers only format and parse.

/** 8650 → "$86.50"; whole dollars drop the cents when `compact` is set ("$100"). */
export function usd(cents: number, opts: { compact?: boolean; sign?: boolean } = {}): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const whole = abs % 100 === 0;
  const body =
    opts.compact && whole
      ? (abs / 100).toLocaleString("en-US")
      : (abs / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const prefix = negative ? "−" : opts.sign && cents > 0 ? "+" : "";
  return `${prefix}$${body}`;
}

/** "12.5", "$12.50", "12" → 1250 / 1200. Returns null for anything that isn't a clean amount. */
export function parseUsd(input: string): number | null {
  const s = input.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [d, c = ""] = s.split(".");
  return Number(d) * 100 + Number(c.padEnd(2, "0"));
}

/** Share of `cents` at `bps` basis points, rounded down to the cent. */
export function shareOf(cents: number, bps: number): number {
  return Math.floor((cents * bps) / 10_000);
}
