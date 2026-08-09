import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { ConnectionDTO, PlatformDef, PlatformKey } from "@shared/types";
import { apiGet, apiPost } from "@/api/client";
import { useToast } from "@/contexts/ToastContext";
import { Badge, Card, LoadingBlock, Spinner } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { timeAgo } from "@/lib/format";

interface SyncOutcome {
  connectionId: string;
  ok: boolean;
  error?: string;
  syncedAt: string;
}

const PLATFORM_STYLE: Record<PlatformKey, { color: string; icon: string; desc: string }> = {
  youtube: { color: "bg-red-50 text-red-600", icon: "▶", desc: "Subscribers, views & YPP estimated revenue" },
  facebook: { color: "bg-sky-50 text-sky-600", icon: "f", desc: "Page followers, impressions & engagement" },
  instagram: { color: "bg-pink-50 text-pink-600", icon: "◉", desc: "Followers, reach, impressions & engagement" },
  adsense: { color: "bg-amber-50 text-amber-600", icon: "$", desc: "Real publisher earnings, clicks & RPM" },
};

function statusTone(status: ConnectionDTO["status"]) {
  switch (status) {
    case "ACTIVE":
      return "green" as const;
    case "EXPIRED":
      return "amber" as const;
    case "REVOKED":
      return "rose" as const;
    default:
      return "slate" as const;
  }
}

export function PlatformsPage() {
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [platforms, setPlatforms] = useState<PlatformDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState<Set<string>>(new Set());
  const [syncAllBusy, setSyncAllBusy] = useState(false);

  const load = async () => {
    try {
      setPlatforms(await apiGet<PlatformDef[]>("/api/platforms"));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load platforms");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // Surface OAuth callback result (redirected back from Google/Meta).
    const oauth = params.get("oauth");
    if (oauth === "success") {
      toast("success", "Platform connected — first sync completed.");
      setParams({}, { replace: true });
    } else if (oauth === "failed") {
      toast("error", "Connection failed. Please try again and approve all requested permissions.");
      setParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connect = async (key: PlatformKey) => {
    try {
      const { url } = await apiPost<{ url: string }>(`/api/platforms/${key}/connect`);
      window.open(url, "_blank", "noopener,noreferrer,width=640,height=700");
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Could not start connection");
    }
  };

  const syncOne = async (connectionId: string) => {
    setSyncing((prev) => new Set(prev).add(connectionId));
    try {
      const outcome = await apiPost<SyncOutcome>(`/api/platforms/${connectionId}/sync`);
      if (outcome.ok) toast("success", "Sync completed");
      else toast("error", `Sync failed: ${outcome.error ?? "unknown error"}`);
      await load();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing((prev) => {
        const next = new Set(prev);
        next.delete(connectionId);
        return next;
      });
    }
  };

  const syncAll = async () => {
    setSyncAllBusy(true);
    try {
      const { outcomes } = await apiPost<{ outcomes: SyncOutcome[] }>("/api/platforms/sync");
      const ok = outcomes.filter((o) => o.ok).length;
      toast("success", `Synced ${ok}/${outcomes.length} connections`);
      await load();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncAllBusy(false);
    }
  };

  const disconnect = async (connectionId: string, accountName: string | null) => {
    if (!window.confirm(`Disconnect "${accountName ?? "this account"}"? Its data history is kept, but it will stop syncing.`)) return;
    try {
      await apiPost(`/api/platforms/${connectionId}/disconnect`);
      toast("success", "Connection removed");
      await load();
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Disconnect failed");
    }
  };

  const hasAnyConnection = useMemo(() => platforms.some((p) => p.connections.length > 0), [platforms]);

  if (loading) return <LoadingBlock label="Loading platforms…" />;

  return (
    <>
      <PageHeader
        title="Platforms"
        subtitle="Connect your accounts via secure OAuth — data syncs automatically."
        right={
          hasAnyConnection ? (
            <button className="btn-primary" disabled={syncAllBusy} onClick={() => void syncAll()}>
              {syncAllBusy ? <Spinner className="h-4 w-4 text-white" /> : "⟳"} Sync all now
            </button>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {platforms.map((p) => {
          const style = PLATFORM_STYLE[p.key];
          return (
            <Card key={p.key} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-xl text-lg font-bold ${style.color}`}>
                    {style.icon}
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-ink-900">{p.label}</h3>
                    <p className="text-xs text-ink-500">{style.desc}</p>
                  </div>
                </div>
                {!p.enabled && (
                  <span className="badge bg-ink-100 text-ink-500" title="OAuth credentials not configured on the server">
                    Unavailable
                  </span>
                )}
              </div>

              <div className="mt-4 flex-1 space-y-2">
                {p.connections.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-ink-200 px-3 py-4 text-center text-sm text-ink-400">
                    Not connected yet
                  </p>
                ) : (
                  p.connections.map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border border-ink-100 px-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-ink-800">{c.accountName ?? c.accountId ?? "Account"}</p>
                        <p className="truncate text-[11px] text-ink-400">
                          Synced {timeAgo(c.lastSyncAt)} {c.lastError && <span className="text-rose-500">· {c.lastError}</span>}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                        <button className="btn-secondary btn-sm" disabled={c.status !== "ACTIVE" || syncing.has(c.id)}
                          onClick={() => void syncOne(c.id)} title="Sync now">
                          {syncing.has(c.id) ? <Spinner className="h-3.5 w-3.5" /> : "⟳"}
                        </button>
                        <button className="btn-ghost btn-sm !text-rose-600 hover:!bg-rose-50" onClick={() => void disconnect(c.id, c.accountName)}
                          title="Disconnect">
                          ✕
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {p.enabled && (
                <button className="btn-secondary mt-4 w-full" onClick={() => void connect(p.key)}>
                  {p.connected ? "+ Add another account" : `+ Connect ${p.label}`}
                </button>
              )}
            </Card>
          );
        })}
      </div>

      <p className="mt-6 text-xs leading-relaxed text-ink-400">
        Connections use official APIs with encrypted token storage. YouTube & AdSense use one Google account; Facebook & Instagram
        use one Meta account. Earnings shown are pulled directly from each platform&apos;s monetization reports.
      </p>
    </>
  );
}
