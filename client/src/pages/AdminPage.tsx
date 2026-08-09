import { useCallback, useEffect, useState } from "react";
import type { AdminStatsDTO, Paginated, UserDTO } from "@shared/types";
import { apiGet, apiPatch, apiPost } from "@/api/client";
import { useToast } from "@/contexts/ToastContext";
import { StatCard } from "@/components/StatCard";
import { Badge, Card, EmptyState, LoadingBlock, Pagination, Spinner } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";

interface AdminUserRow extends UserDTO {
  connectionCount: number;
  conversationCount: number;
}

interface AuditRow {
  id: string;
  userId: string | null;
  userEmail: string | null;
  action: string;
  details: unknown;
  createdAt: string;
}

type Tab = "overview" | "users" | "audit";

export function AdminPage() {
  const [tab, setTab] = useState<Tab>("overview");

  return (
    <>
      <PageHeader title="Admin" subtitle="Platform-wide overview and user management." />
      <div className="mb-6 flex gap-1 rounded-xl border border-ink-200 bg-ink-100/70 p-1 w-fit">
        {(["overview", "users", "audit"] as Tab[]).map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`tab-btn capitalize ${tab === t ? "tab-btn-active" : ""}`}>
            {t === "overview" ? "Overview" : t === "users" ? "Users" : "Audit log"}
          </button>
        ))}
      </div>
      {tab === "overview" && <AdminOverview />}
      {tab === "users" && <AdminUsers />}
      {tab === "audit" && <AdminAudit />}
    </>
  );
}

// ── Overview tab ─────────────────────────────────────────────

function AdminOverview() {
  const { toast } = useToast();
  const [stats, setStats] = useState<AdminStatsDTO | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStats(await apiGet<AdminStatsDTO>("/api/admin/stats"));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load stats");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const syncAll = async () => {
    setSyncing(true);
    try {
      const result = await apiPost<{ total: number; ok: number; failed: number }>("/api/admin/sync-all");
      setLastResult(`Synced ${result.ok}/${result.total} connections${result.failed ? ` · ${result.failed} failed` : ""}`);
      toast("success", `Global sync finished (${result.ok}/${result.total} ok)`);
      await load();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  if (!stats) return <LoadingBlock label="Loading admin stats…" />;

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total users" value={formatNumber(stats.totalUsers)} icon="👥" accent="indigo"
          sub={`${stats.adminUsers} admin${stats.adminUsers === 1 ? "" : "s"}`} />
        <StatCard label="Connections" value={formatNumber(stats.totalConnections)} icon="⬡" accent="sky"
          sub={`${stats.activeConnections} active`} />
        <StatCard label="All-time earnings" value={formatMoney(stats.earningsTotal, stats.earningsCurrency)} icon="₿" accent="emerald"
          sub="Across every creator" />
        <StatCard label="Activity today" value={formatNumber(stats.syncsToday)} icon="⟳" accent="amber"
          sub={`${stats.openConversations} open chats`} />
      </div>

      <Card className="mt-4 flex items-center justify-between gap-4 p-5">
        <div>
          <h3 className="text-sm font-bold text-ink-900">Global platform sync</h3>
          <p className="text-xs text-ink-500">
            Pulls fresh metrics and earnings from every active connection across all users.
            {lastResult && <span className="mt-1 block font-semibold text-emerald-600">{lastResult}</span>}
          </p>
        </div>
        <button className="btn-primary shrink-0" disabled={syncing} onClick={() => void syncAll()}>
          {syncing ? <Spinner className="h-4 w-4 text-white" /> : "⟳"} Run sync now
        </button>
      </Card>
    </>
  );
}

// ── Users tab ────────────────────────────────────────────────

function AdminUsers() {
  const { toast } = useToast();
  const [users, setUsers] = useState<Paginated<AdminUserRow> | null>(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async (page = 1, q = "") => {
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (q) params.set("search", q);
      setUsers(await apiGet<Paginated<AdminUserRow>>(`/api/admin/users?${params}`));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load users");
    }
  }, [toast]);

  useEffect(() => {
    void load(1, search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleRole = async (u: AdminUserRow) => {
    setBusyId(u.id);
    try {
      await apiPatch(`/api/admin/users/${u.id}/role`, { role: u.role === "ADMIN" ? "USER" : "ADMIN" });
      toast("success", `${u.name} is now ${u.role === "ADMIN" ? "a regular user" : "an admin"}`);
      await load(users?.page ?? 1, search);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Role change failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <input className="input max-w-xs" placeholder="Search by name or email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void load(1, search);
          }} />
        <Badge tone="indigo">{users?.total ?? 0} users</Badge>
      </div>

      {users && users.items.length > 0 ? (
        <>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Connections</th>
                  <th>Chats</th>
                  <th>Joined</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.items.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <p className="font-semibold text-ink-800">{u.name}</p>
                      <p className="text-xs text-ink-500">{u.email}{!u.emailVerified && <span className="ml-1 text-amber-600">· unverified</span>}</p>
                    </td>
                    <td>{u.role === "ADMIN" ? <Badge tone="violet">Admin</Badge> : <Badge tone="slate">User</Badge>}</td>
                    <td>{u.connectionCount}</td>
                    <td>{u.conversationCount}</td>
                    <td className="text-ink-500">{formatDateTime(u.createdAt)}</td>
                    <td className="text-right">
                      <button className="btn-secondary btn-sm" disabled={busyId === u.id}
                        onClick={() => void toggleRole(u)}>
                        {busyId === u.id ? "…" : u.role === "ADMIN" ? "Demote" : "Promote"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {users.total > users.pageSize && (
            <Pagination page={users.page} pageSize={users.pageSize} total={users.total}
              onChange={(p) => void load(p, search)} />
          )}
        </>
      ) : (
        <div className="p-6">
          <EmptyState icon="👥" title="No users found" message="Try a different search term." />
        </div>
      )}
    </Card>
  );
}

// ── Audit log tab ────────────────────────────────────────────

function AdminAudit() {
  const { toast } = useToast();
  const [logs, setLogs] = useState<Paginated<AuditRow> | null>(null);

  const load = useCallback(async (page = 1) => {
    try {
      setLogs(await apiGet<Paginated<AuditRow>>(`/api/admin/audit-logs?page=${page}&pageSize=25`));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load audit log");
    }
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="overflow-hidden">
      {logs && logs.items.length > 0 ? (
        <>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>When</th>
                  <th>User</th>
                  <th>Action</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.items.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap text-ink-500">{formatDateTime(l.createdAt)}</td>
                    <td className="font-medium text-ink-700">{l.userEmail ?? "system"}</td>
                    <td><code className="rounded bg-ink-100 px-1.5 py-0.5 text-[11px] text-ink-600">{l.action}</code></td>
                    <td className="max-w-xs truncate text-xs text-ink-500" title={JSON.stringify(l.details)}>
                      {JSON.stringify(l.details)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {logs.total > logs.pageSize && (
            <Pagination page={logs.page} pageSize={logs.pageSize} total={logs.total} onChange={(p) => void load(p)} />
          )}
        </>
      ) : (
        <div className="p-6"><EmptyState icon="⌁" title="No audit entries yet" /></div>
      )}
    </Card>
  );
}
