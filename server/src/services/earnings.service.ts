import { prisma } from "../db";
import { platformEnum, platformKey } from "../platforms/mapping";
import {
  PLATFORM_META,
  type EarningRecordDTO,
  type EarningsSummaryDTO,
  type Paginated,
  type PlatformKey,
} from "../../../shared/types";
import { dateKey, rangeFromDays } from "../utils/dates";

export async function getEarningsSummary(userId: string, rangeDays = 30): Promise<EarningsSummaryDTO> {
  const { start, end } = rangeFromDays(rangeDays);
  const records = await prisma.earningRecord.findMany({
    where: { userId, date: { gte: start, lt: end } },
    include: { connection: { select: { accountName: true } } },
    orderBy: { date: "asc" },
  });

  let total = 0;
  let currency = "USD";
  const byPlatform: EarningsSummaryDTO["byPlatform"] = [];
  const byDay = new Map<string, { total: number; byPlatform: Record<string, number> }>();
  const byPlatformMap = new Map<PlatformKey, number>();

  for (const rec of records) {
    const amount = Number(rec.amount);
    const key = platformKey(rec.platform);
    total += amount;
    currency = rec.currency || currency;

    byPlatformMap.set(key, (byPlatformMap.get(key) ?? 0) + amount);

    const day = dateKey(rec.date);
    const entry = byDay.get(day) ?? { total: 0, byPlatform: {} };
    entry.total += amount;
    entry.byPlatform[key] = (entry.byPlatform[key] ?? 0) + amount;
    byDay.set(day, entry);
  }

  for (const key of byPlatformMap.keys()) {
    byPlatform.push({
      platform: key,
      label: PLATFORM_META[key].label,
      amount: byPlatformMap.get(key) ?? 0,
    });
  }
  byPlatform.sort((a, b) => b.amount - a.amount);

  const trend = [];
  for (let d = new Date(start); d < end; d = new Date(d.getTime() + 86_400_000)) {
    const key = dateKey(d);
    trend.push({ date: key, total: byDay.get(key)?.total ?? 0, byPlatform: byDay.get(key)?.byPlatform ?? {} });
  }

  return { total, currency, byPlatform, trend };
}

export async function listEarningRecords(
  userId: string,
  opts: { platform?: PlatformKey; from?: Date; to?: Date; page?: number; pageSize?: number } = {}
): Promise<Paginated<EarningRecordDTO>> {
  const page = Math.max(opts.page ?? 1, 1);
  const pageSize = Math.min(Math.max(opts.pageSize ?? 50, 1), 200);
  const where = {
    userId,
    ...(opts.platform ? { platform: platformEnum(opts.platform) } : {}),
    ...(opts.from || opts.to
      ? {
          date: {
            ...(opts.from ? { gte: opts.from } : {}),
            ...(opts.to ? { lt: new Date(opts.to.getTime() + 86_400_000) } : {}),
          },
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.earningRecord.findMany({
      where,
      include: { connection: { select: { accountName: true } } },
      orderBy: { date: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.earningRecord.count({ where }),
  ]);

  return {
    items: items.map((r) => ({
      id: r.id,
      platform: platformKey(r.platform),
      accountName: r.connection.accountName,
      date: r.date.toISOString(),
      amount: Number(r.amount),
      currency: r.currency,
      source: r.source,
    })),
    total,
    page,
    pageSize,
  };
}
