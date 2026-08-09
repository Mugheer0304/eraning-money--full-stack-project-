import { metaGet, refreshPageToken } from "../services/oauth/meta.service";
import { dateKey } from "../utils/dates";
import { TokenExpiredError, type AdapterSyncResult, type PlatformAdapter, type SyncContext, type TokenBundle } from "./types";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

interface InsightsResponse {
  data?: Array<{
    name: string;
    period: string;
    values: Array<{ value: number; end_time: string }>;
  }>;
}

/**
 * Meta adapter — used for both Facebook pages and Instagram business
 * accounts. `accessToken` must be a page access token; `refreshToken`
 * holds the 60-day long-lived user token used to re-mint page tokens.
 */
export class MetaAdapter implements PlatformAdapter {
  readonly key: "facebook" | "instagram";
  readonly label: string;

  constructor(key: "facebook" | "instagram") {
    this.key = key;
    this.label = key === "facebook" ? "Facebook" : "Instagram";
  }

  async sync(bundle: TokenBundle, ctx?: SyncContext): Promise<AdapterSyncResult> {
    const accountId = ctx?.accountId;
    if (!accountId) throw new Error("Missing external account id for Meta sync");
    if (!bundle.refreshToken) throw new TokenExpiredError("Missing long-lived user token");

    return this.key === "facebook"
      ? this.syncFacebook(accountId, bundle.accessToken, bundle.refreshToken)
      : this.syncInstagram(accountId, bundle.accessToken, bundle.refreshToken);
  }

  // ── Facebook page ──────────────────────────────────────────

  private async syncFacebook(
    pageId: string,
    pageToken: string,
    userToken: string
  ): Promise<AdapterSyncResult> {
    const page = await metaGet<{ name: string }>(
      `${GRAPH_BASE}/${pageId}?fields=name&access_token=${encodeURIComponent(pageToken)}`
    );

    const lifetime = await metaGet<InsightsResponse>(
      `${GRAPH_BASE}/${pageId}/insights?metric=page_fan_count&period=lifetime&access_token=${encodeURIComponent(pageToken)}`
    );
    const daily = await metaGet<InsightsResponse>(
      `${GRAPH_BASE}/${pageId}/insights?metric=page_impressions,page_engaged_users&period=day&since=${dateKey(new Date(Date.now() - 30 * 86_400_000))}&until=${dateKey(new Date())}&access_token=${encodeURIComponent(pageToken)}`
    );

    const lastValue = (res: InsightsResponse, metric: string) =>
      res.data?.find((d) => d.name === metric)?.values.at(-1)?.value ?? 0;

    return {
      accounts: [{ accountId: pageId, accountName: page.name }],
      metrics: [
        {
          accountId: pageId,
          data: {
            followers: lastValue(lifetime, "page_fan_count"),
            impressions: lastValue(daily, "page_impressions"),
            engagement: lastValue(daily, "page_engaged_users"),
          },
        },
      ],
      earnings: [],
    };
  }

  // ── Instagram business account ─────────────────────────────

  private async syncInstagram(
    igId: string,
    pageToken: string,
    userToken: string
  ): Promise<AdapterSyncResult> {
    void userToken; // IG insights run on the page token
    const account = await metaGet<{ username?: string; followers_count?: number; media_count?: number }>(
      `${GRAPH_BASE}/${igId}?fields=username,followers_count,media_count&access_token=${encodeURIComponent(pageToken)}`
    );
    const insights = await metaGet<InsightsResponse>(
      `${GRAPH_BASE}/${igId}/insights?metric=impressions,reach,engagement&period=day&since=${dateKey(new Date(Date.now() - 30 * 86_400_000))}&until=${dateKey(new Date())}&access_token=${encodeURIComponent(pageToken)}`
    );

    const lastValue = (metric: string) =>
      insights.data?.find((d) => d.name === metric)?.values.at(-1)?.value ?? 0;

    return {
      accounts: [
        {
          accountId: igId,
          accountName: account.username ? `@${account.username}` : "Instagram account",
        },
      ],
      metrics: [
        {
          accountId: igId,
          data: {
            followers: account.followers_count ?? 0,
            impressions: lastValue("impressions"),
            reach: lastValue("reach"),
            engagement: lastValue("engagement"),
          },
        },
      ],
      earnings: [],
    };
  }

  /** Re-mint a page token from the long-lived user token. */
  async refreshPageAccessToken(userToken: string, pageId: string): Promise<string> {
    return refreshPageToken(userToken, pageId);
  }
}
