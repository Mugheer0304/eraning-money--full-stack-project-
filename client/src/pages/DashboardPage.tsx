import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { OverviewDTO, TrendPoint } from "@shared/types";
import { apiGet } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { StatCard } from "@/components/StatCard";
import { Card, EmptyState, LoadingBlock } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatMoney, formatNumber, timeAgo } from "@/lib/format";

const PLATFORM_COLORS: Record<string, string> = {
  youtube: "#ef4444",
  facebook: "#3b82f6",
  instagram: "#ec4899",
  adsense: "#f59e0b",
};

function EarningsChart({ trend }: { trend: TrendPoint[] }) {
  const data = trend.map((t) => ({ date: t.date.slice(5), total: t.values.earnings ?? 0 }));
  return (
    <Card className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink-900">Earnings trend</h3>
          <p className="text-xs text-ink-500">Daily earnings from connected platforms</p>
        </div>
      </div>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <defs>
              <linearGradient id="earningsFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.28} />
                <stop offset="100%" stopColor="#4f46e5" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#94a3b8" }} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tick={{ fontSize: 11, fill: "#94a3b8" }}
              tickLine={false}
              axisLine={false}
              width={48}
              tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))}
            />
            <Tooltip
              formatter={(value) => [formatMoney(Number(value)), "Earnings"]}
              labelStyle={{ color: "#0f172a", fontWeight: 600 }}
              contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", fontSize: 13 }}
            />
            <Area type="monotone" dataKey="total" stroke="#4f46e5" strokeWidth={2.5} fill="url(#earningsFill)" />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [overview, setOverview] = useState<OverviewDTO | null>(null);
  const [trend, setTrend] = useState<TrendPoint[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [ov, tr] = await Promise.all([
          apiGet<OverviewDTO>("/api/metrics/overview?rangeDays=30"),
          apiGet<{ earnings: TrendPoint[] }>("/api/metrics/trends?rangeDays=30"),
        ]);
        if (cancelled) return;
        setOverview(ov);
        setTrend(tr.earnings);
      } catch (err) {
        toast("error", err instanceof Error ? err.message : "Failed to load dashboard");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [toast]);

  if (loading) return <LoadingBlock label="Loading your dashboard…" />;

  return (
    <>
      <PageHeader
        title={`Welcome back, ${user?.name?.split(" ")[0] ?? "creator"}`}
        subtitle={
          overview?.lastSyncAt
            ? `Last data sync ${timeAgo(overview.lastSyncAt)} · ${overview.activeConnections} active connection${overview.activeConnections === 1 ? "" : "s"}`
            : "Connect a platform to start pulling data"
        }
        right={
          user && !user.emailVerified ? (
            <span className="badge bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20">
              ⚠ Verify your email
            </span>
          ) : undefined
        }
      />

      {!overview || (overview.activeConnections === 0 && overview.earningsTotal === 0 && overview.followers === 0) ? (
        <EmptyState
          icon="⬡"
          title="No platforms connected yet"
          message="Connect YouTube, Facebook, Instagram or AdSense to start pulling your metrics and earnings automatically."
          action={<Link className="btn-primary" to="/platforms">Connect a platform</Link>}
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Followers" value={formatNumber(overview.followers)} icon="👥" accent="indigo"
              sub="Across all connected accounts" />
            <StatCard label="Total views" value={formatNumber(overview.views)} icon="▶" accent="sky"
              sub="Lifetime video & content views" />
            <StatCard label="Engagement" value={formatNumber(overview.engagement)} icon="⚡" accent="violet"
              sub="Likes, reactions & interactions" />
            <StatCard label={`Earnings · ${overview.earningsRangeLabel}`} value={formatMoney(overview.earningsTotal, overview.earningsCurrency)}
              icon="₿" accent="emerald" sub="Official platform revenue" />
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <EarningsChart trend={trend} />
            </div>

            <Card className="p-5">
              <h3 className="text-sm font-bold text-ink-900">Platforms</h3>
              <p className="text-xs text-ink-500">Latest snapshot per platform</p>
              <div className="mt-4 space-y-3">
                {overview.platforms.map((p) => (
                  <div key={p.platform} className="flex items-center justify-between gap-3 rounded-lg border border-ink-100 px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: PLATFORM_COLORS[p.platform] ?? "#94a3b8" }} />
                      <div className="leading-tight">
                        <p className="text-sm font-semibold text-ink-800">{p.label}</p>
                        <p className="text-[11px] text-ink-400">{p.connected ? "Connected" : "Not connected"}</p>
                      </div>
                    </div>
                    <div className="text-right leading-tight">
                      <p className="text-sm font-bold text-ink-900">{formatNumber(p.followers)}</p>
                      <p className="text-[11px] text-ink-400">{formatMoney(p.earnings, overview.earningsCurrency)}</p>
                    </div>
                  </div>
                ))}
              </div>
              <Link className="btn-secondary mt-4 w-full" to="/platforms">Manage platforms →</Link>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
