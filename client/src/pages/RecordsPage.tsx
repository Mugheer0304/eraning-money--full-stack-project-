import { useCallback, useEffect, useState } from "react";
import type { Paginated, PlatformKey, RecordItemDTO } from "@shared/types";
import { apiGet } from "@/api/client";
import { useToast } from "@/contexts/ToastContext";
import { Badge, Card, EmptyState, LoadingBlock, Pagination } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatDateTime, formatMoney, formatNumber, metricLabel } from "@/lib/format";

const PLATFORMS: { key: PlatformKey; label: string }[] = [
  { key: "youtube", label: "YouTube" },
  { key: "facebook", label: "Facebook" },
  { key: "instagram", label: "Instagram" },
  { key: "adsense", label: "AdSense" },
];

function KindBadge({ kind }: { kind: RecordItemDTO["kind"] }) {
  return kind === "earnings" ? <Badge tone="emerald">Earnings</Badge> : <Badge tone="violet">Metrics</Badge>;
}

function metricSummary(data: Record<string, number | string>, kind: RecordItemDTO["kind"]): string {
  if (kind === "earnings") {
    const currency = typeof data.currency === "string" ? data.currency : "USD";
    return formatMoney(Number(data.amount ?? 0), currency);
  }
  const parts = Object.entries(data)
    .filter(([, v]) => Number(v) > 0)
    .slice(0, 4)
    .map(([k, v]) => `${metricLabel(k)} ${formatNumber(Number(v))}`);
  return parts.length ? parts.join(" · ") : "No metrics";
}

export function RecordsPage() {
  const { toast } = useToast();
  const [records, setRecords] = useState<Paginated<RecordItemDTO> | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [platform, setPlatform] = useState<string>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (search) params.set("search", search);
      if (platform) params.set("platform", platform);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      setRecords(await apiGet<Paginated<RecordItemDTO>>(`/api/records?${params}`));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load records");
    } finally {
      setLoading(false);
    }
  }, [page, search, platform, from, to, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const applySearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  };

  return (
    <>
      <PageHeader
        title="Records"
        subtitle="Full history of everything synced — snapshots and earnings are kept forever."
      />

      <Card className="mb-4 p-4">
        <form onSubmit={applySearch} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-2">
            <label className="label" htmlFor="rec-search">Search</label>
            <input id="rec-search" className="input" placeholder="Account or platform…" value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="rec-platform">Platform</label>
            <select id="rec-platform" className="input" value={platform} onChange={(e) => { setPlatform(e.target.value); setPage(1); }}>
              <option value="">All platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p.key} value={p.key}>{p.label}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="rec-from">From</label>
            <input id="rec-from" type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
          </div>
          <div>
            <label className="label" htmlFor="rec-to">To</label>
            <input id="rec-to" type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
          </div>
          <div className="flex items-end">
            <button type="submit" className="btn-primary w-full">Apply filters</button>
          </div>
        </form>
      </Card>

      {loading && !records ? (
        <LoadingBlock label="Loading records…" />
      ) : records && records.items.length > 0 ? (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Type</th>
                  <th>Platform</th>
                  <th>Account</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {records.items.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap font-medium text-ink-700">{formatDateTime(r.date)}</td>
                    <td><KindBadge kind={r.kind} /></td>
                    <td>{PLATFORM_LABEL(r.platform)}</td>
                    <td className="text-ink-500">{r.accountName ?? "—"}</td>
                    <td className="max-w-md truncate text-xs text-ink-500" title={JSON.stringify(r.data)}>
                      {metricSummary(r.data, r.kind)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={records.page} pageSize={records.pageSize} total={records.total} onChange={setPage} />
        </Card>
      ) : (
        <EmptyState
          icon="☰"
          title="No records match your filters"
          message="Try clearing the search or widening the date range. Records build up with every sync."
        />
      )}
    </>
  );
}

function PLATFORM_LABEL(key: PlatformKey): string {
  return ({ youtube: "YouTube", facebook: "Facebook", instagram: "Instagram", adsense: "AdSense" } as const)[key];
}
