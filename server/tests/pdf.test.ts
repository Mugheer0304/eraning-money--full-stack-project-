import { describe, expect, it } from "vitest";
import { buildPdfReport } from "../src/utils/pdf";

describe("pdf report builder", () => {
  it("produces a non-empty PDF buffer", async () => {
    const pdf = await buildPdfReport({
      title: "Creator Monetization Report",
      subtitle: "All platforms · 2026-07-01 → 2026-07-30",
      generatedAt: new Date().toISOString(),
      sections: [
        {
          title: "Earnings",
          headers: ["Date", "Platform", "Amount"],
          rows: [
            ["2026-07-01", "YouTube", "12.50"],
            ["2026-07-02", "AdSense", "3.20"],
          ],
          summary: "Total: $15.70",
        },
      ],
    });

    expect(Buffer.isBuffer(pdf)).toBe(true);
    expect(pdf.length).toBeGreaterThan(1000);
    // PDF magic header
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  });

  it("renders multiple sections and many rows", async () => {
    const rows = Array.from({ length: 50 }, (_, i) => [`2026-07-${String(i + 1).padStart(2, "0")}`, "Page", i]);
    const pdf = await buildPdfReport({
      title: "Metrics",
      generatedAt: new Date().toISOString(),
      sections: [
        { title: "Metrics history", headers: ["Date", "Platform", "Value"], rows },
        { title: "Empty", headers: ["A", "B"], rows: [] },
      ],
    });
    expect(pdf.length).toBeGreaterThan(1000);
  });
});
