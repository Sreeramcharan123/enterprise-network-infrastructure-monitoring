import React, { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText, RefreshCw } from "lucide-react";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";

const REPORT_TYPES = [
  { id: "availability", label: "Device Availability Report", desc: "Uptime, reachability status, and latency across inventory" },
  { id: "traffic", label: "Network Traffic Report", desc: "Inbound/outbound throughput, packet loss, and latency history" },
  { id: "incidents", label: "Incident Management Report", desc: "Active and resolved incidents with root causes" },
  { id: "monitoring", label: "Infrastructure Monitoring Report", desc: "CPU, memory, and SNMP polling audit records" },
];

export function ReportsPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [reportType, setReportType] = useState("availability");
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState("");
  const [error, setError] = useState("");

  const loadPreview = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/reports/preview?report_type=${reportType}&mode=${mode}`);
      setPreview(res);
    } catch (err) {
      setError(err.message || "Failed to generate report preview");
    } finally {
      setLoading(false);
    }
  }, [reportType, mode]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const handleExport = async (format) => {
    setExporting(format);
    setError("");
    try {
      const filename = `noc_${reportType}_${mode}_report.${format}`;
      await api.downloadFile(
        `/reports/export?report_type=${reportType}&format=${format}&mode=${mode}`,
        filename
      );
    } catch (err) {
      setError(err.message || `Failed to export ${format.toUpperCase()}`);
    } finally {
      setExporting("");
    }
  };

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Executive Reports &amp; Exports</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Generate availability, traffic, incident, and monitoring reports in PDF or CSV format
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleExport("csv")}
            disabled={!!exporting}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-50"
          >
            <FileSpreadsheet className="h-4 w-4" />
            {exporting === "csv" ? "Exporting..." : "Export CSV"}
          </button>
          <button
            type="button"
            onClick={() => handleExport("pdf")}
            disabled={!!exporting}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            {exporting === "pdf" ? "Generating PDF..." : "Export PDF"}
          </button>
          <button
            type="button"
            onClick={loadPreview}
            className="rounded-lg border border-slate-700 bg-[#0B1220] p-2 text-slate-300 hover:border-cyan-500/40"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {/* Report Selector Cards */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {REPORT_TYPES.map((rt) => {
          const active = rt.id === reportType;
          return (
            <button
              key={rt.id}
              type="button"
              onClick={() => setReportType(rt.id)}
              className={`rounded-xl border p-3.5 text-left transition ${
                active
                  ? "border-cyan-500/60 bg-cyan-500/10"
                  : "border-slate-800 bg-[#0B1220] hover:border-slate-700"
              }`}
            >
              <p className="text-xs font-bold text-white">{rt.label}</p>
              <p className="mt-1 text-[11px] text-slate-400">{rt.desc}</p>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Report Preview */}
      <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-white">{preview?.title || "Report Preview"}</h3>
              <DataModePill isDemo={isDemo} size="xs" />
            </div>
            <div className="mt-1 space-y-0.5 text-xs text-slate-400">
              {(preview?.summary || []).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
            <Download className="h-3.5 w-3.5 text-cyan-400" />
            {(preview?.rows || []).length} row(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <tr>
                {(preview?.headers || []).map((h) => (
                  <th key={h} className="px-3 py-2.5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 font-mono">
              {(preview?.rows || []).length === 0 ? (
                <tr>
                  <td
                    colSpan={(preview?.headers || []).length || 1}
                    className="px-3 py-8 text-center font-sans text-slate-400"
                  >
                    No records available for this report in {mode.toUpperCase()} mode.
                  </td>
                </tr>
              ) : (
                preview.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-900/40">
                    {row.map((cell, cidx) => (
                      <td key={cidx} className="px-3 py-2 text-slate-200">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
