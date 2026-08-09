import { prisma } from "../db";
import { platformEnum, platformKey } from "../platforms/mapping";
import { PLATFORM_META, type PlatformKey, type ReportFormat, type ReportScope } from "../../../shared/types";
import { toCsv } from "../utils/csv";
import { buildPdfReport } from "../utils/pdf";
import { dateKey, formatMoney, rangeFromDays } from "../utils/dates";

export interface ReportRequest {
  from?: Date;
  to?: Date;
  platform?: PlatformKey;
  scope: ReportScope;
  format: ReportFormat;
}

export interface ReportResult {
  content: Buffer | string;
  contentType: string;
  filename: string;
}

export async function generateReport(userId: string, req: ReportRequest): Promise<ReportResult> {
  const defaultRange = rangeFromDays(90);
  const from = req.from ?? defaultRange.start;
  const to = req.to ?? defaultRange.end;
  const endExclusive = new Date(to.getTime() + 86_400_000);
  const platformFilter = req.platform ? { platform: platformEnum(req.platform) } : {};

  const [snapshots, earnings] = await Promise.all([
    prisma.metricSnapshot.findMany({
      where: { userId, ...platformFilter, syncedAt: { gte: from, lt: endExclusive } },
      include: { connection: { select: { accountName: true } } },
      orderBy: { syncedAt: "asc" },
    }),
    prisma.earningRecord.findMany({
      where: { userId, ...platformFilter, date: { gte: from, lt: endExclusive } },
      include: { connection: { select: { accountName: true } } },
      orderBy: { date: "asc" },
    }),
  ]);

  const includeMetrics = req.scope === "metrics" || req.scope === "all";
  const includeEarnings = req.scope === "earnings" || req.scope === "all";

  const platformLabel = req.platform ? PLATFORM_META[req.platform].label : "All platforms";
  const title = "Creator Monetization Report";
  const subtitle = `${platformLabel} · ${dateKey(from)} → ${dateKey(to)}`;

  if (req.format === "csv") {
    const rows: Record<string, unknown>[] = [];
    if (includeMetrics) {
      for (const s of snapshots) {
        const data = s.data as Record<string, number>;
        for (const [metric, value] of Object.entries(data)) {
          rows.push({
            Type: "metrics",
            Date: dateKey(s.syncedAt),
            Platform: PLATFORM_META[platformKey(s.platform)].label,
            Account: s.connection.accountName ?? "",
            Metric: metric,
            Value: value,
            Unit: "",
          });
        }
      }
    }
    if (includeEarnings) {
      for (const e of earnings) {
        rows.push({
          Type: "earnings",
          Date: dateKey(e.date),
          Platform: PLATFORM_META[platformKey(e.platform)].label,
          Account: e.connection.accountName ?? "",
          Metric: "earnings",
          Value: Number(e.amount),
          Unit: e.currency,
        });
      }
    }
    return {
      content: toCsv(rows),
      contentType: "text/csv; charset=utf-8",
      filename: `report_${dateKey(from)}_${dateKey(to)}.csv`,
    };
  }

  // ── PDF ──
  const totalEarnings = earnings.reduce((sum, e) => sum + Number(e.amount), 0);
  const currency = earnings[0]?.currency ?? "USD";
  const sections: Parameters<typeof buildPdfReport>[0]["sections"] = [];

  if (includeMetrics) {
    sections.push({
      title: "Metrics history",
      headers: ["Date", "Platform", "Account", "Followers", "Views", "Impressions", "Engagement"],
      rows: snapshots.map((s) => {
        const d = s.data as Record<string, number>;
        return [
          dateKey(s.syncedAt),
          PLATFORM_META[platformKey(s.platform)].label,
          s.connection.accountName ?? "-",
          d.followers ?? 0,
          d.views ?? 0,
          d.impressions ?? 0,
          d.engagement ?? 0,
        ];
      }),
    });
  }

  if (includeEarnings) {
    sections.push({
      title: "Earnings",
      headers: ["Date", "Platform", "Account", "Source", "Amount"],
      rows: earnings.map((e) => [
        dateKey(e.date),
        PLATFORM_META[platformKey(e.platform)].label,
        e.connection.accountName ?? "-",
        e.source,
        formatMoney(Number(e.amount), e.currency),
      ]),
      summary: `Total: ${formatMoney(totalEarnings, currency)}`,
    });
  }

  const pdf = await buildPdfReport({
    title,
    subtitle,
    generatedAt: new Date().toISOString(),
    sections,
  });

  return {
    content: pdf,
    contentType: "application/pdf",
    filename: `report_${dateKey(from)}_${dateKey(to)}.pdf`,
  };
}
