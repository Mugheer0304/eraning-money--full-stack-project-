import { prisma } from "../db";
import { cacheGet, cacheSet } from "../redis";
import { platformEnum, platformKey } from "../platforms/mapping";
import {
  PLATFORM_KEYS,
  PLATFORM_META,
  type MetricData,
  type MetricSnapshotDTO,
  type OverviewDTO,
  type PlatformKey,
  type TrendPoint,
} from "../../../shared/types";
import { dateKey, rangeFromDays } from "../utils/dates";

const CACHE_TTL = 60;

/**
 * Aggregates the latest snapshot per platform connection and sums
 * earnings over the requested window. Cached briefly in Redis.
 */
export async function getOverview(userId: string, rangeDays = 30): Promise<OverviewDTO> {
  const cacheKey = `overview:${userId}:${rangeDays}`;
  const cached = await cacheGet<OverviewDTO>(cacheKey);
  if (cached) return cached;

  const [snapshots, earnings, connections] = await Promise.all([
    prisma.metricSnapshot.findMany({
      where: { userId },
      include: { connection: { select: { platform: true, accountName: true } } },
      orderBy: { syncedAt: "desc" },
    }),
    prisma.earningRecord.findMany({
      where: { userId, date: { gte: rangeFromDays(rangeDays).start } },
      select: { platform: true, amount: true, currency: true },
    }),
    prisma.platformConnection.findMany({
      where: { userId },
      select: { status: true, lastSyncAt: true },
    }),
  ]);

  // Latest snapshot per connection (snapshots arrive newest-first).
  const latestByConn = new Map<string, { data: MetricData; platform: string; accountName: string | null }>();
  for (const s of snapshots) {
    if (!latestByConn.has(s.connectionId)) {
      latestByConn.set(s.connectionId, {
        data: s.data as MetricData,
        platform: platformKey(s.platform),
        accountName: s.connection.accountName,
      });
    }
  }

  const addNumbers = (target: Record<string, number>, src: MetricData) => {
    for (const [k, v] of Object.entries(src)) {
      if (typeof v === "number") target[k] = (target[k] ?? 0) + v;
    }
  };

  const platforms: OverviewDTO["platforms"] = [];
  const totals: Record<string, number> = { followers: 0, views: 0, engagement: 0 };
  let earningsTotal = 0;
  let earningsCurrency = "USD";

  for (const key of PLATFORM_KEYS) {
    const enumKey = platformEnum(key);
    const connSnapshots = [...latestByConn.values()].filter((s) => s.platform === key);
    const agg: Record<string, number> = {};
    for (const s of connSnapshots) addNumbers(agg, s.data);

    const platEarnings = earnings
      .filter((e) => e.platform === enumKey)
      .reduce((sum, e) => {
        earningsCurrency = e.currency || earningsCurrency;
        return sum + Number(e.amount);
      }, 0);
    earningsTotal += platEarnings;

    platforms.push({
      platform: key,
      label: PLATFORM_META[key].label,
      connected: connSnapshots.length > 0,
      followers: agg.followers ?? 0,
      views: agg.views ?? 0,
      earnings: platEarnings,
    });

    totals.followers += agg.followers ?? 0;
    totals.views += agg.views ?? 0;
    totals.engagement += agg.engagement ?? 0;
  }

  const lastSyncAt = connections
    .map((c) => c.lastSyncAt?.getTime() ?? 0)
    .reduce((max, t) => Math.max(max, t), 0);

  const dto: OverviewDTO = {
    followers: totals.followers,
    views: totals.views,
    engagement: totals.engagement,
    earningsTotal,
    earningsCurrency,
    earningsRangeLabel: `Last ${rangeDays} days`,
    lastSyncAt: lastSyncAt ? new Date(lastSyncAt).toISOString() : null,
    activeConnections: connections.filter((c) => c.status === "ACTIVE").length,
    platforms,
  };

  await cacheSet(cacheKey, dto, CACHE_TTL);
  return dto;
}

/** Latest snapshot per platform (for the platform details view). */
export async function getLatestMetrics(userId: string): Promise<MetricSnapshotDTO[]> {
  const snapshots = await prisma.metricSnapshot.findMany({
    where: { userId },
    include: { connection: { select: { platform: true, accountName: true } } },
    orderBy: { syncedAt: "desc" },
  });
  const seen = new Set<string>();
  const out: MetricSnapshotDTO[] = [];
  for (const s of snapshots) {
    if (seen.has(s.connectionId)) continue;
    seen.add(s.connectionId);
    out.push({
      id: s.id,
      platform: platformKey(s.platform),
      accountName: s.connection.accountName,
      data: s.data as MetricData,
      syncedAt: s.syncedAt.toISOString(),
    });
  }
  return out;
}

/** Earnings trend (daily) + sparse snapshot history for charts. */
export async function getTrends(
  userId: string,
  opts: { platform?: PlatformKey; rangeDays?: number } = {}
): Promise<{ earnings: TrendPoint[]; snapshots: TrendPoint[] }> {
  const rangeDays = opts.rangeDays ?? 30;
  const { start, end } = rangeFromDays(rangeDays);
  const platformFilter = opts.platform ? { platform: platformEnum(opts.platform) } : {};

  const [earnings, snapshots] = await Promise.all([
    prisma.earningRecord.findMany({
      where: { userId, date: { gte: start, lt: end }, ...platformFilter },
      select: { date: true, amount: true },
      orderBy: { date: "asc" },
    }),
    prisma.metricSnapshot.findMany({
      where: { userId, syncedAt: { gte: start, lt: end }, ...platformFilter },
      select: { syncedAt: true, data: true },
      orderBy: { syncedAt: "asc" },
    }),
  ]);

  // Fill every day in the range so charts are continuous.
  const byDay = new Map<string, number>();
  for (const e of earnings) {
    const key = dateKey(e.date);
    byDay.set(key, (byDay.get(key) ?? 0) + Number(e.amount));
  }
  const earningsTrend: TrendPoint[] = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86_400_000)) {
    const key = dateKey(d);
    earningsTrend.push({ date: key, values: { earnings: byDay.get(key) ?? 0 } });
  }

  const snapshotTrend: TrendPoint[] = snapshots.map((s) => {
    const data = s.data as Record<string, number>;
    return {
      date: dateKey(s.syncedAt),
      values: { followers: data.followers ?? 0, views: data.views ?? 0 },
    };
  });

  return { earnings: earningsTrend, snapshots: snapshotTrend };
}
