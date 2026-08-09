import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EarningRecordDTO, EarningsSummaryDTO, Paginated, PlatformKey } from "@shared/types";
import { apiGet } from "@/api/client";
import { useToast } from "@/contexts/ToastContext";
import { StatCard } from "@/components/StatCard";
import { Badge, Card, EmptyState, LoadingBlock, Pagination } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatDate, formatMoney, formatNumber } from "@/lib/format";

const PLATFORM_COLORS: Record<string, string> = {
  youtube: "#ef4444",
  facebook: "#3b82f6",
  instagram: "#ec4899",
  adsense: "#f59e0b",
};

const RANGES = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
];

export function EarningsPage() {
  const { toast } = useToast();
  const [rangeDays, setRangeDays] = useState(30);
  const [summary, setSummary] = useState<EarningsSummaryDTO | null>(null);
  const [records, setRecords] = useState<Paginated<EarningRecordDTO> | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [s, r] = await Promise.all([
        apiGet<EarningsSummaryDTO>(`/api/earnings/summary?rangeDays=${rangeDays}`),
        apiGet<Paginated<EarningRecordDTO>>(`/api/earnings?page=${page}&pageSize=25`),
      ]);
      setSummary(s);
      setRecords(r);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load earnings");
    } finally {
      setLoading(false);
    }
  }, [rangeDays, page, toast]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  if (loading && !summary) return <LoadingBlock label="Loading earnings…" />;

  const chartData = (summary?.trend ?? []).map((t) => {
    const row: Record<string, string | number> = { date: t.date.slice(5), total: t.total };
    for (const [key, value] of Object.entries(t.byPlatform)) row[key] = value;
    return row;
  });

  const hasData = (summary?.total ?? 0) > 0 || (records?.total ?? 0) > 0;

  return (
    <>
      <PageHeader
        title="Earnings"
        subtitle="Official revenue pulled from platform monetization reports."
        right={
          <div className="flex rounded-lg border border-ink-200 bg-white p-0.5 shadow-sm">
            {RANGES.map((r) => (
              <button
                key={r.days}
                onClick={() => setRangeDays(r.days)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                  rangeDays === r.days ? "bg-brand-600 text-white" : "text-ink-500 hover:text-ink-800"
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        }
      />

      {!hasData ? (
        <EmptyState
          icon="₿"
          title="No earnings data yet"
          message="Earnings appear automatically after you connect a monetized YouTube channel or an AdSense publisher account."
          action={<Link className="btn-primary" to="/platforms">Connect a platform</Link>}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label={`Total (last ${rangeDays}d)`} value={formatMoney(summary?.total ?? 0, summary?.currency ?? "USD")}
              icon="₿" accent="emerald" sub={summary?.currency ?? "USD"} />
            {(summary?.byPlatform ?? []).map((p, i) => (
              <StatCard
                key={p.platform}
                label={p.label}
                value={formatMoney(p.amount, summary?.currency ?? "USD")}
                icon="◔"
                accent={(["emerald", "indigo", "sky", "amber"] as const)[i % 4]}
                sub={`${formatNumber(summary?.total && p.amount ? (p.amount / summary.total) * 100 : 0)}% of total`}
              />
            ))}
            {Array.from({ length: Math.max(0, 4 - (summary?.byPlatform.length ?? 0)) }).map((_, i) => (
              <StatCard key={`empty-${i}`} label="—" value="–" icon="·" accent="slate" />
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="p-5 lg:col-span-2">
              <h3 className="text-sm font-bold text-ink-900">Daily earnings by platform</h3>
              <p className="text-xs text-ink-500">Stacked by source · last {rangeDays} days</p>
              <div className="mt-4 h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} minTickGap={24} />
                    <YAxis tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} width={48}
                      tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                    <Tooltip
                      formatter={(value: number | string, name) => [formatMoney(Number(value)), name]}
                      labelStyle={{ color: "#0f172a", fontWeight: 600 }}
                      contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 13 }}
                    />
                    {Object.keys(PLATFORM_COLORS)
                      .filter((key) => chartData.some((row) => Number(row[key] ?? 0) > 0))
                      .map((key) => (
                        <Area key={key} type="monotone" dataKey={key} stackId="1" stroke={PLATFORM_COLORS[key]}
                          strokeWidth={1.5} fill={PLATFORM_COLORS[key]} fillOpacity={0.55} />
                      ))}
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h3 className="text-sm font-bold text-ink-900">Share of earnings</h3>
              <p className="text-xs text-ink-500">Where your revenue comes from</p>
              <div className="mt-4 space-y-3">
                {(summary?.byPlatform ?? []).map((p) => {
                  const pct = summary?.total ? (p.amount / summary.total) * 100 : 0;
                  return (
                    <div key={p.platform}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-semibold text-ink-700">{p.label}</span>
                        <span className="text-ink-500">{pct.toFixed(0)}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                        <div className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, background: PLATFORM_COLORS[p.platform] ?? "#94a3b8" }} />
                      </div>
                    </div>
                  );
                })}
                {(summary?.byPlatform.length ?? 0) === 0 && (
                  <p className="text-sm text-ink-400">No platform revenue in this range.</p>
                )}
              </div>
            </Card>
          </div>

          <Card className="mt-4 overflow-hidden">
            <div className="flex items-center justify-between px-4 pt-4">
              <h3 className="text-sm font-bold text-ink-900">Earning records</h3>
              <Badge tone="emerald">{records?.total ?? 0} entries</Badge>
            </div>
            {records && records.items.length > 0 ? (
              <>
                <div className="mt-3 overflow-x-auto">
                  <table className="table-base">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th>Platform</th>
                        <th>Account</th>
                        <th>Source</th>
                        <th className="text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {records.items.map((r) => (
                        <tr key={r.id}>
                          <td className="whitespace-nowrap font-medium text-ink-700">{formatDate(r.date)}</td>
                          <td>{PLATFORM_LABEL(r.platform)}</td>
                          <td className="text-ink-500">{r.accountName ?? "—"}</td>
                          <td><code className="rounded bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-600">{r.source}</code></td>
                          <td className="text-right font-bold text-emerald-600">{formatMoney(r.amount, r.currency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {records.total > records.pageSize && (
                  <Pagination page={records.page} pageSize={records.pageSize} total={records.total} onChange={setPage} />
                )}
              </>
            ) : (
              <div className="p-6"><EmptyState icon="₿" title="No earning records" message="Records appear after the first sync." /></div>
            )}
          </Card>
        </>
      )}
    </>
  );
}

function PLATFORM_LABEL(key: PlatformKey): string {
  return ({ youtube: "YouTube", facebook: "Facebook", instagram: "Instagram", adsense: "AdSense" } as const)[key];
}
