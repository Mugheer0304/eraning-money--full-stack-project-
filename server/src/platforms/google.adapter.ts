import { withGoogleClient } from "../services/oauth/google.service";
import { dateKey } from "../utils/dates";
import type { AdapterSyncResult, PlatformAdapter, TokenBundle } from "./types";

const ACCOUNTS_URL = "https://adsense.googleapis.com/v2/accounts";
const REPORT_DAYS = 90;

interface AccountsResponse {
  accounts?: Array<{ name: string; displayName?: string }>;
}

interface ReportResponse {
  headers?: Array<{ name: string; type: string; currency?: string }>;
  rows?: Array<{ cells: Array<{ value: string }> }>;
  totals?: { cells: Array<{ value: string }> };
}

/**
 * AdSense adapter — pulls real publisher earnings from the AdSense
 * Management API (the only platform here that exposes actual payouts).
 */
export class AdsenseAdapter implements PlatformAdapter {
  readonly key = "adsense" as const;
  readonly label = "Google AdSense";

  async sync(bundle: TokenBundle): Promise<AdapterSyncResult> {
    const { data, tokensOut } = await withGoogleClient(bundle, async (client) => {
      const accountsRes = await client.request<AccountsResponse>({ url: ACCOUNTS_URL });
      const accounts = accountsRes.data.accounts ?? [];
      if (accounts.length === 0) {
        return { accounts: [], metrics: [], earnings: [] };
      }

      const end = new Date();
      const start = new Date(end.getTime() - (REPORT_DAYS - 1) * 86_400_000);
      const result: AdapterSyncResult = { accounts: [], metrics: [], earnings: [] };

      for (const acc of accounts) {
        const accountId = acc.name; // e.g. "accounts/pub-1234567890"
        const accountName = acc.displayName ?? accountId;

        const reportRes = await client.request<ReportResponse>({
          url: `https://adsense.googleapis.com/v2/${accountId}/reports:generate`,
          params: {
            startDate: dateKey(start),
            endDate: dateKey(end),
            metrics: "EARNINGS,CLICKS,PAGE_RPM,IMPRESSIONS",
            dimensions: "DATE",
            "dateRange": undefined,
          },
        });
        const report = reportRes.data;
        const headers = (report.headers ?? []).map((h) => h.name);
        const idx = (name: string) => headers.indexOf(name);
        const currency = report.headers?.find((h) => h.name === "EARNINGS")?.currency ?? "USD";

        result.accounts.push({ accountId, accountName });

        for (const row of report.rows ?? []) {
          const dateStr = row.cells[idx("DATE")]?.value ?? "";
          const amount = parseAmount(row.cells[idx("EARNINGS")]?.value);
          const clicks = Number(row.cells[idx("CLICKS")]?.value ?? 0);
          const pageRpm = Number(row.cells[idx("PAGE_RPM")]?.value ?? 0);
          const impressions = Number(row.cells[idx("IMPRESSIONS")]?.value ?? 0);
          if (!dateStr) continue;

          if (amount > 0 || impressions > 0) {
            result.earnings.push({
              accountId,
              date: new Date(`${dateStr}T00:00:00Z`),
              amount,
              currency,
              source: "adsense_report",
              metadata: { clicks, pageRpm, impressions },
            });
          }
        }

        // Current metrics come from the report totals.
        const totals = report.totals?.cells ?? [];
        result.metrics.push({
          accountId,
          data: {
            earnings: parseAmount(totals[idx("EARNINGS")]?.value),
            clicks: Number(totals[idx("CLICKS")]?.value ?? 0),
            pageRpm: Number(totals[idx("PAGE_RPM")]?.value ?? 0),
            impressions: Number(totals[idx("IMPRESSIONS")]?.value ?? 0),
          },
        });
      }

      return result;
    });

    return { ...data, tokensOut };
  }
}

function parseAmount(value: string | undefined): number {
  const n = Number(value ?? "0");
  return Number.isFinite(n) ? n : 0;
}
