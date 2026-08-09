import { describe, expect, it } from "vitest";
import { toCsv } from "../src/utils/csv";

describe("csv writer", () => {
  it("writes headers and rows", () => {
    const csv = toCsv([
      { Date: "2026-08-01", Platform: "YouTube", Value: 42 },
      { Date: "2026-08-02", Platform: "AdSense", Value: 12.5 },
    ]);
    expect(csv).toContain("Date,Platform,Value");
    expect(csv).toContain("2026-08-01,YouTube,42");
    expect(csv).toContain("2026-08-02,AdSense,12.5");
  });

  it("prepends a UTF-8 BOM for Excel", () => {
    expect(toCsv([{ a: 1 }])).toMatch(/^\uFEFF/);
  });

  it("quotes cells containing commas, quotes and newlines", () => {
    const csv = toCsv([{ name: 'Smith, "John"', note: "line1\nline2" }]);
    expect(csv).toContain('"Smith, ""John"""');
    expect(csv).toContain('"line1\nline2"');
  });

  it("handles empty input", () => {
    expect(toCsv([])).toBe("\uFEFF");
  });

  it("renders null/undefined as empty cells", () => {
    const csv = toCsv([{ a: null, b: undefined, c: 0 }]);
    expect(csv).toContain(",,0");
  });
});
