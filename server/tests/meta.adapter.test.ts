import { describe, expect, it, vi, beforeEach } from "vitest";
import { TokenExpiredError } from "../src/platforms/types";
import { MetaAdapter } from "../src/platforms/meta.adapter";

const { fetchMock } = vi.hoisted(() => ({ fetchMock: vi.fn() }));

vi.stubGlobal("fetch", fetchMock);

describe("Meta adapter", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("syncs a Facebook page: followers, impressions, engagement", async () => {
    const jsonFor = (url: string) => {
      if (url.includes("/insights?metric=page_fan_count")) {
        return { data: [{ name: "page_fan_count", period: "lifetime", values: [{ value: 1234, end_time: "2026-08-01T07:00:00+0000" }] }] };
      }
      if (url.includes("page_impressions,page_engaged_users")) {
        return {
          data: [
            { name: "page_impressions", period: "day", values: [{ value: 5000, end_time: "2026-08-01T07:00:00+0000" }] },
            { name: "page_engaged_users", period: "day", values: [{ value: 88, end_time: "2026-08-01T07:00:00+0000" }] },
          ],
        };
      }
      if (url.includes("fields=name")) {
        return { name: "My Cool Page" };
      }
      return {};
    };
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () => jsonFor(url),
    }));

    const adapter = new MetaAdapter("facebook");
    const result = await adapter.sync(
      { accessToken: "page-token", refreshToken: "user-token" },
      { accountId: "page-1" }
    );

    expect(result.accounts[0]).toEqual({ accountId: "page-1", accountName: "My Cool Page" });
    expect(result.metrics[0].data).toEqual({ followers: 1234, impressions: 5000, engagement: 88 });
    expect(result.earnings).toEqual([]);
  });

  it("syncs an Instagram business account with reach and media count", async () => {
    const jsonFor = (url: string) => {
      if (url.includes("fields=username,followers_count,media_count")) {
        return { username: "creator", followers_count: 9876, media_count: 120 };
      }
      if (url.includes("/insights?metric=impressions,reach,engagement")) {
        return {
          data: [
            { name: "impressions", period: "day", values: [{ value: 30000, end_time: "2026-08-01T07:00:00+0000" }] },
            { name: "reach", period: "day", values: [{ value: 20000, end_time: "2026-08-01T07:00:00+0000" }] },
            { name: "engagement", period: "day", values: [{ value: 1500, end_time: "2026-08-01T07:00:00+0000" }] },
          ],
        };
      }
      return {};
    };
    fetchMock.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () => jsonFor(url),
    }));

    const adapter = new MetaAdapter("instagram");
    const result = await adapter.sync(
      { accessToken: "page-token", refreshToken: "user-token" },
      { accountId: "ig-1" }
    );

    expect(result.accounts[0].accountName).toBe("@creator");
    expect(result.metrics[0].data).toEqual({
      followers: 9876,
      impressions: 30000,
      reach: 20000,
      engagement: 1500,
    });
  });

  it("throws TokenExpiredError on Graph error code 190 (bad token)", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ error: { message: "Session has expired", code: 190 } }),
    });

    const adapter = new MetaAdapter("facebook");
    await expect(
      adapter.sync({ accessToken: "expired", refreshToken: "rt" }, { accountId: "page-1" })
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });

  it("requires a long-lived user token", async () => {
    const adapter = new MetaAdapter("facebook");
    await expect(
      adapter.sync({ accessToken: "t", refreshToken: null }, { accountId: "page-1" })
    ).rejects.toBeInstanceOf(TokenExpiredError);
  });
});
