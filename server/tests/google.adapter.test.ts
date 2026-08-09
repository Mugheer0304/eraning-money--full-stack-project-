import { describe, expect, it, vi, beforeEach } from "vitest";

const { requestMock } = vi.hoisted(() => ({ requestMock: vi.fn() }));

vi.mock("google-auth-library", () => {
  class MockOAuth2Client {
    credentials: Record<string, unknown> = {};
    setCredentials(creds: Record<string, unknown>) {
      this.credentials = creds;
    }
    async request<T>(opts: unknown): Promise<{ data: T }> {
      return requestMock(opts) as Promise<{ data: T }>;
    }
  }
  return { OAuth2Client: MockOAuth2Client };
});

import { AdsenseAdapter } from "../src/platforms/google.adapter";

describe("AdSense adapter", () => {
  beforeEach(() => {
    requestMock.mockReset();
  });

  it("parses daily earnings, clicks, RPM and impressions from the report", async () => {
    requestMock.mockImplementation((opts: { url: string }) => {
      if (opts.url === "https://adsense.googleapis.com/v2/accounts") {
        return { data: { accounts: [{ name: "accounts/pub-123", displayName: "My Publisher" }] } };
      }
      return {
        data: {
          headers: [
            { name: "DATE" },
            { name: "EARNINGS", currency: "USD" },
            { name: "CLICKS" },
            { name: "PAGE_RPM" },
            { name: "IMPRESSIONS" },
          ],
          rows: [
            {
              cells: [
                { value: "2026-07-01" },
                { value: "1.23" },
                { value: "10" },
                { value: "0.51" },
                { value: "2400" },
              ],
            },
            {
              cells: [
                { value: "2026-07-02" },
                { value: "0" },
                { value: "0" },
                { value: "0" },
                { value: "0" },
              ],
            },
          ],
          // totals.cells align with the header order (index 0 = DATE slot).
          totals: {
            cells: [
              { value: "" },
              { value: "1.23" },
              { value: "10" },
              { value: "0.51" },
              { value: "2400" },
            ],
          },
        },
      };
    });

    const adapter = new AdsenseAdapter();
    const result = await adapter.sync({
      accessToken: "fake-access",
      refreshToken: "fake-refresh",
    });

    expect(result.accounts).toEqual([
      { accountId: "accounts/pub-123", accountName: "My Publisher" },
    ]);

    // Zero-earnings days are still recorded when they have impressions,
    // but the fully-empty day is skipped.
    expect(result.earnings).toHaveLength(1);
    expect(result.earnings[0]).toMatchObject({
      amount: 1.23,
      currency: "USD",
      source: "adsense_report",
      metadata: { clicks: 10, pageRpm: 0.51, impressions: 2400 },
    });
    expect(result.earnings[0].date.toISOString().slice(0, 10)).toBe("2026-07-01");

    expect(result.metrics[0].data).toMatchObject({
      earnings: 1.23,
      clicks: 10,
      pageRpm: 0.51,
      impressions: 2400,
    });
  });

  it("returns an empty result when no AdSense accounts exist", async () => {
    requestMock.mockResolvedValue({ data: { accounts: [] } });
    const adapter = new AdsenseAdapter();
    const result = await adapter.sync({ accessToken: "t", refreshToken: null });
    expect(result.accounts).toEqual([]);
    expect(result.earnings).toEqual([]);
  });

  it("keeps the same tokens when the client did not rotate them", async () => {
    requestMock.mockResolvedValue({ data: { accounts: [] } });
    const adapter = new AdsenseAdapter();
    const result = await adapter.sync({ accessToken: "old-token", refreshToken: "rt", expiryDate: 123 });
    expect(result.tokensOut).toEqual({ accessToken: "old-token", refreshToken: "rt", expiryDate: 123 });
  });
});
