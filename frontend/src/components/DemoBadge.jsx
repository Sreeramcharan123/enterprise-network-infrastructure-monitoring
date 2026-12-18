import React from "react";
import { FlaskConical, Radio } from "lucide-react";

export function DataModePill({ isDemo, size = "sm" }) {
  if (isDemo) {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 font-semibold tracking-wider text-amber-300 ${
          size === "xs" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-xs"
        }`}
      >
        <FlaskConical className="h-3 w-3" />
        DEMO
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 font-semibold tracking-wider text-emerald-300 ${
        size === "xs" ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-0.5 text-xs"
      }`}
    >
      <Radio className="h-3 w-3 animate-pulse" />
      LIVE
    </span>
  );
}

export function DataModeBanner({ isDemo, onSwitchMode }) {
  if (isDemo) {
    return (
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            <strong className="font-semibold text-amber-300">DEMO SIMULATION MODE:</strong> Displaying simulated NOC
            devices, SNMP counters, Zabbix hosts, and security logs clearly tagged as <code className="rounded bg-amber-500/20 px-1">DEMO</code>.
          </span>
        </div>
        {onSwitchMode && (
          <button
            type="button"
            onClick={() => onSwitchMode("live")}
            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 font-medium text-emerald-300 transition hover:bg-emerald-500/25"
          >
            Switch to LIVE Mode
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-2.5 text-xs text-emerald-200">
      <div className="flex items-center gap-2.5">
        <Radio className="h-4 w-4 shrink-0 text-emerald-400" />
        <span>
          <strong className="font-semibold text-emerald-300">LIVE INFRASTRUCTURE MODE:</strong> Only real devices, live
          SNMP/TCP polls, and configured Zabbix telemetry are shown. Unreachable hosts never display fabricated metrics.
        </span>
      </div>
      {onSwitchMode && (
        <button
          type="button"
          onClick={() => onSwitchMode("demo")}
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1 font-medium text-amber-300 transition hover:bg-amber-500/20"
        >
          Preview DEMO Mode
        </button>
      )}
    </div>
  );
}
