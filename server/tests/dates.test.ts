import { describe, expect, it } from "vitest";
import { addDays, dateKey, formatMoney, rangeFromDays, startOfDayUtc } from "../src/utils/dates";

describe("date helpers", () => {
  it("normalizes to UTC midnight", () => {
    const d = new Date("2026-08-09T15:30:00Z");
    expect(startOfDayUtc(d).toISOString()).toBe("2026-08-09T00:00:00.000Z");
  });

  it("adds days across month boundaries", () => {
    expect(dateKey(addDays(new Date("2026-08-31T00:00:00Z"), 1))).toBe("2026-09-01");
    expect(dateKey(addDays(new Date("2026-01-31T00:00:00Z"), 1))).toBe("2026-02-01");
  });

  it("builds inclusive day ranges", () => {
    const { start, end } = rangeFromDays(7);
    expect(dateKey(end)).toBe(dateKey(new Date()));
    const span = (end.getTime() - start.getTime()) / 86_400_000 + 1;
    expect(span).toBe(7);
  });

  it("formats money with a currency", () => {
    expect(formatMoney(1234.5, "USD")).toBe("$1,234.50");
    expect(formatMoney(0, "EUR")).toContain("0.00");
  });

  it("falls back gracefully on unknown currency codes", () => {
    expect(formatMoney(5, "NOTREAL")).toBe("NOTREAL 5.00");
  });
});
