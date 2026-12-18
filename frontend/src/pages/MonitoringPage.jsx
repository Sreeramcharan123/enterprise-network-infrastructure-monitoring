import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Play, RefreshCw } from "lucide-react";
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
import { StatusBadge } from "../components/StatusBadge";

export function MonitoringPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [devices, setDevices] = useState([]);
  const [latestMap, setLatestMap] = useState({});
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [history, setHistory] = useState([]);
  const [pollingAll, setPollingAll] = useState(false);
  const [pollingId, setPollingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [devs, latest] = await Promise.all([
        api.get(`/devices?mode=${mode}`),
        api.get(`/monitoring/latest?mode=${mode}`),
      ]);
      setDevices(devs);
      const map = {};
      for (const item of latest.items || []) {
        map[item.device_id] = item;
      }
      setLatestMap(map);

      const activeId =
        selectedDeviceId && devs.some((d) => d.id === selectedDeviceId)
          ? selectedDeviceId
          : devs[0]?.id || "";
      setSelectedDeviceId(activeId);

      if (activeId) {
        const hist = await api.get(`/monitoring/metrics?mode=${mode}&device_id=${activeId}&limit=40`);
        setHistory(hist.items || []);
      } else {
        setHistory([]);
      }
    } catch (err) {
      setError(err.message || "Failed to load monitoring data");
    } finally {
      setLoading(false);
    }
  }, [mode, selectedDeviceId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectDevice = async (devId) => {
    setSelectedDeviceId(devId);
    if (!devId) {
      setHistory([]);
      return;
    }
    try {
      const hist = await api.get(`/monitoring/metrics?mode=${mode}&device_id=${devId}&limit=40`);
      setHistory(hist.items || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const handlePollAll = async () => {
    setPollingAll(true);
    setError("");
    setFeedback("");
    try {
      const res = await api.post(`/monitoring/poll-all?mode=${mode}`);
      setFeedback(
        `Completed ${isDemo ? "DEMO" : "LIVE"} SNMP poll across ${res.polled_count} device(s).`
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Poll-all failed");
    } finally {
      setPollingAll(false);
    }
  };

  const handlePollSingle = async (dev) => {
    setPollingId(dev.id);
    setError("");
    setFeedback("");
    try {
      const snap = await api.post(`/monitoring/poll/${dev.id}`);
      if (snap.poll_success) {
        setFeedback(`Polled ${dev.hostname} (${snap.poll_method}) — status ${snap.status.toUpperCase()}.`);
      } else {
        setFeedback(`Poll for ${dev.hostname} reported ${snap.status.toUpperCase()}: ${snap.error_message}`);
      }
      await loadData();
    } catch (err) {
      setError(err.message || "Poll failed");
    } finally {
      setPollingId(null);
    }
  };

  const selectedLatest = latestMap[selectedDeviceId];
  const chartData = useMemo(
    () =>
      history.map((h) => ({
        time: h.recorded_at ? new Date(h.recorded_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "",
        cpu_pct: h.cpu_pct,
        memory_pct: h.memory_pct,
        in_traffic_mbps: h.in_traffic_mbps,
        out_traffic_mbps: h.out_traffic_mbps,
        latency_ms: h.latency_ms,
        packet_loss_pct: h.packet_loss_pct,
      })),
    [history]
  );

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">SNMP Network Monitoring &amp; Telemetry</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Interface counters, CPU &amp; memory utilization, packet loss, and round-trip latency
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePollAll}
            disabled={pollingAll || devices.length === 0}
            className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            <Play className={`h-3.5 w-3.5 ${pollingAll ? "animate-spin" : ""}`} />
            {pollingAll ? "Polling..." : `Poll All (${mode.toUpperCase()})`}
          </button>
          <button
            type="button"
            onClick={loadData}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mb-4 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Device Telemetry Summary Table */}
      <div className="mb-6 overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Device</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">CPU %</th>
              <th className="px-4 py-3">Memory %</th>
              <th className="px-4 py-3">In / Out Mbps</th>
              <th className="px-4 py-3">Packet Loss</th>
              <th className="px-4 py-3">Latency</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3 text-right">Poll</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {devices.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-slate-400">
                  No devices available in {mode.toUpperCase()} mode.
                </td>
              </tr>
            ) : (
              devices.map((dev) => {
                const snap = latestMap[dev.id];
                const isSelected = dev.id === selectedDeviceId;
                return (
                  <tr
                    key={dev.id}
                    onClick={() => handleSelectDevice(dev.id)}
                    className={`cursor-pointer transition ${
                      isSelected ? "bg-cyan-500/10" : "hover:bg-slate-900/40"
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">{dev.hostname}</span>
                        <DataModePill isDemo={dev.is_demo} size="xs" />
                      </div>
                      <p className="font-mono text-[11px] text-slate-400">{dev.ip_address}</p>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={snap?.status || dev.status} />
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {snap?.cpu_pct !== null && snap?.cpu_pct !== undefined ? `${snap.cpu_pct}%` : "N/A"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {snap?.memory_pct !== null && snap?.memory_pct !== undefined ? `${snap.memory_pct}%` : "N/A"}
                    </td>
                    <td className="px-4 py-3 font-mono text-cyan-300">
                      {snap?.in_traffic_mbps !== null && snap?.in_traffic_mbps !== undefined
                        ? `${snap.in_traffic_mbps} / ${snap.out_traffic_mbps ?? 0}`
                        : "N/A"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {snap?.packet_loss_pct !== null && snap?.packet_loss_pct !== undefined
                        ? `${snap.packet_loss_pct}%`
                        : "N/A"}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-200">
                      {snap?.latency_ms !== null && snap?.latency_ms !== undefined ? `${snap.latency_ms} ms` : "N/A"}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-400">
                      {snap?.poll_method || "Not polled"}
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handlePollSingle(dev)}
                        disabled={pollingId === dev.id}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-50"
                      >
                        <Activity className={`h-3 w-3 ${pollingId === dev.id ? "animate-spin" : ""}`} />
                        Poll
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Selected Device Details & Charts */}
      {selectedDeviceId && (
        <div className="space-y-5">
          {selectedLatest?.error_message && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              <strong>Latest Poll Diagnostics ({selectedLatest.hostname}):</strong> {selectedLatest.error_message}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  CPU &amp; Memory History ({selectedLatest?.hostname || "Device"})
                </h3>
                <DataModePill isDemo={isDemo} size="xs" />
              </div>
              {chartData.some((d) => d.cpu_pct !== null) ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                      <YAxis domain={[0, 100]} stroke="#64748b" tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "12px" }} />
                      <Line type="monotone" dataKey="cpu_pct" name="CPU %" stroke="#34d399" strokeWidth={2} />
                      <Line type="monotone" dataKey="memory_pct" name="Memory %" stroke="#f59e0b" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-xs text-slate-500">
                  No CPU/Memory samples recorded for this device yet.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-white">
                  Traffic (Mbps) &amp; Latency / Loss
                </h3>
                <DataModePill isDemo={isDemo} size="xs" />
              </div>
              {chartData.length > 0 ? (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                      <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "12px" }} />
                      <Area type="monotone" dataKey="in_traffic_mbps" name="In Mbps" stroke="#06b6d4" fill="#06b6d4" fillOpacity={0.2} />
                      <Area type="monotone" dataKey="out_traffic_mbps" name="Out Mbps" stroke="#818cf8" fill="#818cf8" fillOpacity={0.2} />
                      <Area type="monotone" dataKey="latency_ms" name="Latency (ms)" stroke="#f43f5e" fill="#f43f5e" fillOpacity={0.1} />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="py-16 text-center text-xs text-slate-500">
                  Run a poll to capture latency and traffic telemetry.
                </p>
              )}
            </div>
          </div>

          {/* Interface Table */}
          <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">
                SNMP Interface Status ({selectedLatest?.hostname || "Selected Device"})
              </h3>
              <span className="font-mono text-[11px] text-slate-400">
                {selectedLatest?.sys_descr || "No sysDescr"}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-4">Interface</th>
                    <th className="py-2 pr-4">Admin</th>
                    <th className="py-2 pr-4">Oper</th>
                    <th className="py-2 pr-4">Speed</th>
                    <th className="py-2 pr-4">Inbound</th>
                    <th className="py-2 pr-4">Outbound</th>
                    <th className="py-2">Errors</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {(selectedLatest?.interfaces || []).length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center font-sans text-slate-500">
                        No SNMP interface entries captured for this device.
                      </td>
                    </tr>
                  ) : (
                    selectedLatest.interfaces.map((iface, idx) => (
                      <tr key={`${iface.name}-${idx}`}>
                        <td className="py-2 pr-4 font-semibold text-slate-200">{iface.name}</td>
                        <td className="py-2 pr-4"><StatusBadge value={iface.admin_status} /></td>
                        <td className="py-2 pr-4"><StatusBadge value={iface.oper_status} /></td>
                        <td className="py-2 pr-4 text-slate-300">{iface.speed_mbps} Mbps</td>
                        <td className="py-2 pr-4 text-cyan-300">{iface.in_mbps} Mbps</td>
                        <td className="py-2 pr-4 text-indigo-300">{iface.out_mbps} Mbps</td>
                        <td className={`py-2 ${iface.errors > 0 ? "text-rose-400" : "text-slate-400"}`}>
                          {iface.errors}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
