import { prisma } from "../db";
import { platformEnum, platformKey } from "../platforms/mapping";
import { PLATFORM_META, type Paginated, type PlatformKey, type RecordItemDTO } from "../../../shared/types";
import { dateKey, rangeFromDays } from "../utils/dates";

export interface RecordsQuery {
  search?: string;
  platform?: PlatformKey;
  from?: Date;
  to?: Date;
  page?: number;
  pageSize?: number;
}

/**
 * Searchable history of everything the system has pulled:
 * metric snapshots (each sync event) + earning records.
 * Defaults to the last 90 days to bound the result set.
 */
export async function listRecords(userId: string, query: RecordsQuery = {}): Promise<Paginated<RecordItemDTO>> {
  const page = Math.max(query.page ?? 1, 1);
  const pageSize = Math.min(Math.max(query.pageSize ?? 50, 1), 200);

  const defaultRange = rangeFromDays(90);
  const from = query.from ?? defaultRange.start;
  const to = query.to ?? defaultRange.end;

  const platformFilter = query.platform ? { platform: platformEnum(query.platform) } : {};

  const [snapshots, earnings] = await Promise.all([
    prisma.metricSnapshot.findMany({
      where: {
        userId,
        ...platformFilter,
        syncedAt: { gte: from, lt: new Date(to.getTime() + 86_400_000) },
      },
      include: { connection: { select: { accountName: true } } },
      orderBy: { syncedAt: "desc" },
    }),
    prisma.earningRecord.findMany({
      where: {
        userId,
        ...platformFilter,
        date: { gte: from, lt: new Date(to.getTime() + 86_400_000) },
      },
      include: { connection: { select: { accountName: true } } },
      orderBy: { date: "desc" },
    }),
  ]);

  const search = query.search?.trim().toLowerCase() ?? "";
  const matchesSearch = (accountName: string | null, platform: PlatformKey) => {
    if (!search) return true;
    return (
      (accountName ?? "").toLowerCase().includes(search) ||
      PLATFORM_META[platform].label.toLowerCase().includes(search)
    );
  };

  const items: RecordItemDTO[] = [
    ...snapshots.map((s) => ({
      id: s.id,
      kind: "metrics" as const,
      platform: platformKey(s.platform),
      accountName: s.connection.accountName,
      date: s.syncedAt.toISOString(),
      data: s.data as Record<string, number>,
      syncedAt: s.syncedAt.toISOString(),
    })),
    ...earnings.map((e) => ({
      id: e.id,
      kind: "earnings" as const,
      platform: platformKey(e.platform),
      accountName: e.connection.accountName,
      date: e.date.toISOString(),
      data: { amount: Number(e.amount), currency: e.currency },
      syncedAt: e.createdAt.toISOString(),
    })),
  ]
    .filter((r) => matchesSearch(r.accountName, r.platform))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    total: items.length,
    page,
    pageSize,
  };
}

/** Distinct sync-days per platform (used for report date hints). */
export async function availableDateRange(userId: string): Promise<{ earliest: string; latest: string }> {
  const [firstE, firstM] = await Promise.all([
    prisma.earningRecord.findFirst({ where: { userId }, orderBy: { date: "asc" } }),
    prisma.metricSnapshot.findFirst({ where: { userId }, orderBy: { syncedAt: "asc" } }),
  ]);
  const earliest = firstE?.date ?? firstM?.syncedAt ?? new Date();
  const latest = new Date();
  return { earliest: dateKey(earliest), latest: dateKey(latest) };
}
