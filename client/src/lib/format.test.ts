import { describe, expect, it } from "vitest";
import { cx, formatMoney, formatNumber, metricLabel, timeAgo } from "./format";

describe("client format helpers", () => {
  it("formats compact numbers", () => {
    expect(formatNumber(1234)).toBe("1,234");
    expect(formatNumber(2_500_000)).toBe("2.5M");
    expect(formatNumber(null)).toBe("–");
  });

  it("formats money with currency", () => {
    expect(formatMoney(12.5)).toBe("$12.50");
    expect(formatMoney(1000, "EUR")).toBe("€1,000.00");
  });

  it("combines class names and drops falsy values", () => {
    expect(cx("a", false, "b", null, undefined, "c")).toBe("a b c");
  });

  it("maps metric keys to labels", () => {
    expect(metricLabel("followers")).toBe("Followers");
    expect(metricLabel("pageRpm")).toBe("Page RPM");
    expect(metricLabel("unknown_thing")).toBe("unknown_thing");
  });

  it("renders relative time", () => {
    expect(timeAgo(null)).toBe("never");
    expect(timeAgo(new Date().toISOString())).toBe("just now");
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    expect(timeAgo(fiveMinAgo)).toBe("5m ago");
  });
});
