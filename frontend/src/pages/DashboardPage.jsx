import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Cpu,
  HardDrive,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";
import { StatCard } from "../components/StatCard";
import { SeverityBadge, StatusBadge } from "../components/StatusBadge";

export function DashboardPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api.get(`/dashboard/summary?mode=${mode}`);
      setData(res);
    } catch (err) {
      setError(err.message || "Failed to load dashboard summary");
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const kpis = data?.kpis || {};
  const breakdown = data?.device_type_breakdown || {};
  const trafficSeries = data?.traffic_series || [];
  const resourceSeries = data?.resource_series || [];

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">NOC Executive Overview</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Unified infrastructure availability, throughput, compute utilization, and active incident feed
          </p>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0B1220] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh Telemetry
        </button>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          title="Total Devices"
          value={kpis.total_devices ?? 0}
          subtitle={`${kpis.online_devices ?? 0} online · ${kpis.offline_devices ?? 0} offline · ${kpis.degraded_devices ?? 0} degraded`}
          icon={Server}
          accent="cyan"
          badge={<DataModePill isDemo={isDemo} size="xs" />}
        />
        <StatCard
          title="Availability"
          value={kpis.availability_pct !== null && kpis.availability_pct !== undefined ? `${kpis.availability_pct}%` : "N/A"}
          subtitle="Across monitored inventory"
          icon={ShieldCheck}
          accent="emerald"
        />
        <StatCard
          title="Avg CPU / Memory"
          value={
            kpis.avg_cpu_pct !== null && kpis.avg_cpu_pct !== undefined
              ? `${kpis.avg_cpu_pct}% / ${kpis.avg_memory_pct ?? 0}%`
              : "No Samples"
          }
          subtitle="Latest SNMP / Zabbix telemetry"
          icon={Cpu}
          accent="indigo"
        />
        <StatCard
          title="Aggregate Traffic"
          value={
            kpis.total_in_mbps !== null && kpis.total_in_mbps !== undefined
              ? `${kpis.total_in_mbps} / ${kpis.total_out_mbps ?? 0} Mbps`
              : "No Samples"
          }
          subtitle="Inbound / Outbound throughput"
          icon={ArrowDownUp}
          accent="cyan"
        />
        <StatCard
          title="Active Incidents"
          value={kpis.active_incidents_count ?? 0}
          subtitle="Open, investigating, or mitigated"
          icon={AlertTriangle}
          accent={kpis.active_incidents_count > 0 ? "rose" : "emerald"}
        />
      </div>

      {/* Charts Grid */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">Network Traffic Statistics (Mbps)</h3>
              <p className="text-xs text-slate-400">Aggregated inbound vs outbound throughput</p>
            </div>
            <DataModePill isDemo={isDemo} size="xs" />
          </div>
          {trafficSeries.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trafficSeries}>
                  <defs>
                    <linearGradient id="inGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="outGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#818cf8" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#818cf8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="inbound_mbps"
                    name="Inbound Mbps"
                    stroke="#06b6d4"
                    fill="url(#inGrad)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="outbound_mbps"
                    name="Outbound Mbps"
                    stroke="#818cf8"
                    fill="url(#outGrad)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 text-center">
              <Activity className="mb-2 h-6 w-6 text-slate-500" />
              <p className="text-xs font-medium text-slate-300">No traffic telemetry recorded in {mode.toUpperCase()} mode</p>
              <button
                type="button"
                onClick={() => navigate("/devices")}
                className="mt-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                Add Live Devices &amp; Run SNMP Poll
              </button>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-white">CPU &amp; Memory Utilization (%)</h3>
              <p className="text-xs text-slate-400">Mean device compute &amp; memory load over time</p>
            </div>
            <DataModePill isDemo={isDemo} size="xs" />
          </div>
          {resourceSeries.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={resourceSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 100]} stroke="#64748b" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#0f172a",
                      borderColor: "#334155",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="cpu_pct"
                    name="CPU %"
                    stroke="#34d399"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="memory_pct"
                    name="Memory %"
                    stroke="#f59e0b"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 text-center">
              <HardDrive className="mb-2 h-6 w-6 text-slate-500" />
              <p className="text-xs font-medium text-slate-300">No CPU/memory samples in {mode.toUpperCase()} mode</p>
              <button
                type="button"
                onClick={() => navigate("/monitoring")}
                className="mt-3 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/20"
              >
                Open Network Monitoring
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Panels */}
      <div className="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Inventory Breakdown */}
        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Device Inventory Breakdown</h3>
            <button
              type="button"
              onClick={() => navigate("/devices")}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Manage →
            </button>
          </div>
          <div className="space-y-3">
            {[
              { label: "Routers", count: breakdown.router ?? 0, color: "bg-cyan-400" },
              { label: "Switches", count: breakdown.switch ?? 0, color: "bg-indigo-400" },
              { label: "Firewalls", count: breakdown.firewall ?? 0, color: "bg-amber-400" },
              { label: "Servers", count: breakdown.server ?? 0, color: "bg-emerald-400" },
            ].map((item) => {
              const pct = kpis.total_devices > 0 ? Math.round((item.count / kpis.total_devices) * 100) : 0;
              return (
                <div key={item.label}>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-slate-300">{item.label}</span>
                    <span className="font-mono text-slate-400">
                      {item.count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                    <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Active Incidents */}
        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Active Incidents</h3>
            <button
              type="button"
              onClick={() => navigate("/incidents")}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              View All →
            </button>
          </div>
          <div className="space-y-2.5">
            {(data?.active_incidents || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No active incidents in {mode.toUpperCase()} mode.</p>
            ) : (
              data.active_incidents.map((inc) => (
                <div
                  key={inc.id}
                  onClick={() => navigate("/incidents")}
                  className="cursor-pointer rounded-lg border border-slate-800/90 bg-slate-900/50 p-3 transition hover:border-slate-700"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge value={inc.severity} />
                    <StatusBadge value={inc.status} />
                  </div>
                  <p className="mt-1.5 text-xs font-medium text-slate-100">{inc.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">
                    {inc.device_hostname || "Infrastructure"} · Assigned: {inc.assigned_to || "unassigned"}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Alerts */}
        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Recent Alerts &amp; Events</h3>
            <button
              type="button"
              onClick={() => navigate("/security")}
              className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
            >
              Audit Log →
            </button>
          </div>
          <div className="space-y-2.5">
            {(data?.recent_alerts || []).length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">No alerts recorded yet in {mode.toUpperCase()} mode.</p>
            ) : (
              data.recent_alerts.map((al) => (
                <div
                  key={al.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-900/40 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge value={al.severity} />
                    <span className="font-mono text-[10px] text-slate-500">
                      {al.timestamp ? new Date(al.timestamp).toLocaleTimeString() : ""}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-200">{al.title}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-400">Target: {al.target}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
