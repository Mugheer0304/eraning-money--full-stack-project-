import { useEffect, useState, type FormEvent } from "react";
import type { PlatformKey, ReportFormat, ReportScope } from "@shared/types";
import { apiGet, downloadReport } from "@/api/client";
import { useToast } from "@/contexts/ToastContext";
import { Card } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatDate } from "@/lib/format";

const PLATFORMS: { key: PlatformKey | ""; label: string }[] = [
  { key: "", label: "All platforms" },
  { key: "youtube", label: "YouTube" },
  { key: "facebook", label: "Facebook" },
  { key: "instagram", label: "Instagram" },
  { key: "adsense", label: "AdSense" },
];

export function ReportsPage() {
  const { toast } = useToast();
  const [scope, setScope] = useState<ReportScope>("all");
  const [format, setFormat] = useState<ReportFormat>("csv");
  const [platform, setPlatform] = useState<string>("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [dateHint, setDateHint] = useState<{ earliest: string; latest: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void apiGet<{ earliest: string; latest: string }>("/api/records/date-range")
      .then(setDateHint)
      .catch(() => undefined);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (from && to && from > to) {
      toast("error", "The start date must be on or before the end date");
      return;
    }
    setBusy(true);
    try {
      const params = new URLSearchParams({ format, scope });
      if (platform) params.set("platform", platform);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      await downloadReport(`/api/reports?${params}`);
      toast("success", `Report downloaded (${format.toUpperCase()})`);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Report generation failed");
    } finally {
      setBusy(false);
    }
  };

  const selectClass =
    "input";

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Export your data as CSV or PDF for accountants, tax filing or archives."
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <form onSubmit={(e) => void submit(e)} className="space-y-5">
            <div>
              <label className="label">What to include</label>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    { value: "all", label: "Everything", desc: "Metrics + earnings" },
                    { value: "earnings", label: "Earnings only", desc: "Revenue records" },
                    { value: "metrics", label: "Metrics only", desc: "Growth & reach" },
                  ] as { value: ReportScope; label: string; desc: string }[]
                ).map((opt) => (
                  <label key={opt.value}
                    className={`flex cursor-pointer flex-col gap-0.5 rounded-xl border-2 p-3 transition-all ${
                      scope === opt.value ? "border-brand-500 bg-brand-50" : "border-ink-200 hover:border-ink-300"
                    }`}>
                    <input type="radio" name="scope" value={opt.value} checked={scope === opt.value}
                      onChange={() => setScope(opt.value)} className="sr-only" />
                    <span className="text-sm font-bold text-ink-800">{opt.label}</span>
                    <span className="text-xs text-ink-500">{opt.desc}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="rep-format">Format</label>
                <select id="rep-format" className={selectClass} value={format} onChange={(e) => setFormat(e.target.value as ReportFormat)}>
                  <option value="csv">CSV (spreadsheet)</option>
                  <option value="pdf">PDF (document)</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="rep-platform">Platform</label>
                <select id="rep-platform" className={selectClass} value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  {PLATFORMS.map((p) => (
                    <option key={p.key} value={p.key}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1" />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="rep-from">From</label>
                <input id="rep-from" type="date" className={selectClass} value={from} onChange={(e) => setFrom(e.target.value)}
                  min={dateHint?.earliest} max={dateHint?.latest ?? undefined} />
              </div>
              <div>
                <label className="label" htmlFor="rep-to">To</label>
                <input id="rep-to" type="date" className={selectClass} value={to} onChange={(e) => setTo(e.target.value)}
                  min={dateHint?.earliest} max={dateHint?.latest ?? undefined} />
              </div>
            </div>

            {dateHint && (
              <p className="text-xs text-ink-400">
                Your data spans <span className="font-semibold text-ink-600">{formatDate(`${dateHint.earliest}T00:00:00Z`)}</span> →{" "}
                <span className="font-semibold text-ink-600">{formatDate(`${dateHint.latest}T00:00:00Z`)}</span>. Empty ranges generate empty reports.
              </p>
            )}

            <button type="submit" disabled={busy} className="btn-primary w-full py-2.5 sm:w-auto sm:px-8">
              {busy ? "Generating…" : `Download ${format.toUpperCase()} report`}
            </button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-900">What you get</h3>
            <ul className="mt-3 space-y-2 text-sm text-ink-600">
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Daily earnings with platform & account</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Metric history (followers, views, reach)</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Branded PDF with totals</li>
              <li className="flex gap-2"><span className="text-brand-600">✓</span> Excel-friendly CSV with UTF-8 BOM</li>
            </ul>
          </Card>
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-900">Note</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-500">
              Reports include only data already synced from the official APIs. Run a sync before exporting to include the latest numbers.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}
