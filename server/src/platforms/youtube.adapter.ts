import { withGoogleClient } from "../services/oauth/google.service";
import { dateKey } from "../utils/dates";
import type { AdapterSyncResult, PlatformAdapter, TokenBundle } from "./types";

const CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels";
const ANALYTICS_URL = "https://youtubeanalytics.googleapis.com/v2/reports";
const ANALYTICS_DAYS = 30;

interface ChannelResponse {
  items?: Array<{
    id?: string;
    snippet?: { title?: string };
    statistics?: { subscriberCount?: string; viewCount?: string; videoCount?: string };
  }>;
}

interface AnalyticsResponse {
  columnHeaders?: Array<{ name: string; dataType: string }>;
  rows?: Array<Array<string | number>>;
}

/**
 * YouTube adapter.
 *  - Data API v3 for channel identity + current stats (subs, views, videos)
 *  - Analytics API for the last 30 days of views, watch time and
 *    *estimated revenue* (available for monetized channels in YPP).
 */
export class YoutubeAdapter implements PlatformAdapter {
  readonly key = "youtube" as const;
  readonly label = "YouTube";

  async sync(bundle: TokenBundle): Promise<AdapterSyncResult> {
    const { data, tokensOut } = await withGoogleClient(bundle, async (client) => {
      const channelRes = await client.request<ChannelResponse>({
        url: CHANNELS_URL,
        params: { part: "snippet,statistics", mine: "true" },
      });
      const channel = channelRes.data.items?.[0];
      if (!channel?.id) {
        throw new Error("No YouTube channel found for this account");
      }
      const accountId = channel.id;
      const accountName = channel.snippet?.title ?? "YouTube Channel";
      const stats = channel.statistics ?? {};

      const metrics = {
        subscribers: num(stats.subscriberCount),
        views: num(stats.viewCount),
        videos: num(stats.videoCount),
      };

      // ── Analytics (last N days, day granularity) ──
      const end = new Date();
      const start = new Date(end.getTime() - (ANALYTICS_DAYS - 1) * 86_400_000);
      let earnings: AdapterSyncResult["earnings"] = [];
      let analyticsViews = 0;

      try {
        const analytics = await client.request<AnalyticsResponse>({
          url: ANALYTICS_URL,
          params: {
            ids: "channel==MINE",
            startDate: dateKey(start),
            endDate: dateKey(end),
            metrics: "views,estimatedMinutesWatched,estimatedRevenue,adImpressions",
            dimensions: "day",
            sort: "day",
          },
        });

        const headers = (analytics.data.columnHeaders ?? []).map((h) => h.name);
        const idx = (name: string) => headers.indexOf(name);

        for (const row of analytics.data.rows ?? []) {
          const dateStr = String(row[idx("day")] ?? "");
          const revenue = toNumber(row[idx("estimatedRevenue")]);
          analyticsViews += toNumber(row[idx("views")]);
          if (dateStr && revenue > 0) {
            earnings.push({
              accountId,
              date: new Date(`${dateStr}T00:00:00Z`),
              amount: revenue,
              currency: "USD",
              source: "youtube_analytics",
              metadata: { views: toNumber(row[idx("views")]) },
            });
          }
        }
      } catch (err) {
        // Analytics can be unavailable (not monetized / analytics off).
        console.warn(`[youtube] analytics skipped for ${accountId}:`, (err as Error).message);
      }

      return {
        accounts: [{ accountId, accountName }],
        metrics: [
          {
            accountId,
            data: { ...metrics, views: Math.max(metrics.views ?? 0, analyticsViews) },
          },
        ],
        earnings,
      };
    });

    return { ...data, tokensOut };
  }
}

function num(value: string | number | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function toNumber(value: string | number | undefined): number {
  if (value === undefined || value === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}
