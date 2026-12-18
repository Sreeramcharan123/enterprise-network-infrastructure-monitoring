import React from "react";

const STATUS_STYLES = {
  online: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  up: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  compliant: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  resolved: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  closed: "border-slate-500/40 bg-slate-500/15 text-slate-300",
  degraded: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  warning: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  investigating: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  mitigated: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  contained: "border-cyan-500/40 bg-cyan-500/15 text-cyan-300",
  offline: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  down: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  non_compliant: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  open: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  unknown: "border-slate-600/50 bg-slate-700/30 text-slate-300",
};

const SEVERITY_STYLES = {
  critical: "border-rose-500/50 bg-rose-500/20 text-rose-300",
  disaster: "border-rose-500/50 bg-rose-500/20 text-rose-300",
  high: "border-orange-500/40 bg-orange-500/15 text-orange-300",
  average: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  medium: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  warning: "border-amber-500/40 bg-amber-500/15 text-amber-300",
  low: "border-sky-500/40 bg-sky-500/15 text-sky-300",
  information: "border-sky-500/40 bg-sky-500/15 text-sky-300",
};

export function StatusBadge({ value }) {
  const key = (value || "unknown").toLowerCase();
  const cls = STATUS_STYLES[key] || STATUS_STYLES.unknown;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}>
      {key.replace("_", " ")}
    </span>
  );
}

export function SeverityBadge({ value }) {
  const key = (value || "low").toLowerCase();
  const cls = SEVERITY_STYLES[key] || SEVERITY_STYLES.low;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cls}`}>
      {key}
    </span>
  );
}
