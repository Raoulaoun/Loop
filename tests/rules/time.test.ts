import { describe, expect, it } from "vitest";
import { beirutMonthRange, monthKey, previousBeirutMonth } from "@/lib/time";

describe("Beirut months", () => {
  it("starts months at Beirut midnight, in winter and summer time", () => {
    expect(beirutMonthRange(new Date("2026-12-10T10:00:00Z")).start.toISOString()).toBe(
      "2026-11-30T22:00:00.000Z",
    );
    expect(beirutMonthRange(new Date("2026-07-10T10:00:00Z")).start.toISOString()).toBe(
      "2026-06-30T21:00:00.000Z",
    );
    expect(monthKey(new Date("2026-11-30T22:30:00Z"))).toBe("2026-12");
    expect(previousBeirutMonth(new Date("2026-12-02T01:00:00Z")).key).toBe("2026-11");
  });
});
