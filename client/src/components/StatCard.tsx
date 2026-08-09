import { type ReactNode } from "react";
import { cx } from "@/lib/format";

const ACCENTS = {
  indigo: "bg-brand-50 text-brand-600",
  emerald: "bg-emerald-50 text-emerald-600",
  sky: "bg-sky-50 text-sky-600",
  amber: "bg-amber-50 text-amber-600",
  violet: "bg-violet-50 text-violet-600",
  rose: "bg-rose-50 text-rose-600",
  slate: "bg-ink-100 text-ink-400",
} as const;

export type StatAccent = keyof typeof ACCENTS;

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = "indigo",
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  icon: ReactNode;
  accent?: StatAccent;
}) {
  return (
    <div className="card card-hover flex items-start gap-4 p-5">
      <div className={cx("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg", ACCENTS[accent])}>
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-ink-400">{label}</p>
        <p className="mt-0.5 truncate text-2xl font-extrabold tracking-tight text-ink-900">{value}</p>
        {sub && <p className="mt-1 truncate text-xs text-ink-500">{sub}</p>}
      </div>
    </div>
  );
}
