import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, PlugZap, RefreshCw, Save } from "lucide-react";
import {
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
import { SeverityBadge, StatusBadge } from "../components/StatusBadge";

export function ZabbixPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [config, setConfig] = useState(null);
  const [form, setForm] = useState({
    url: "",
    authMode: "token",
    api_token: "",
    username: "",
    password: "",
    verify_ssl: true,
  });

  const [hosts, setHosts] = useState([]);
  const [selectedHostIds, setSelectedHostIds] = useState([]);
  const [problems, setProblems] = useState([]);
  const [history, setHistory] = useState([]);
  const [configured, setConfigured] = useState(false);

  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const loadZabbix = useCallback(async () => {
    setError("");
    try {
      const cfg = await api.get("/zabbix/config");
      setConfig(cfg);
      if (cfg.configured) {
        setForm((prev) => ({
          ...prev,
          url: cfg.url || prev.url,
          authMode: cfg.auth_method === "credentials" ? "credentials" : "token",
          username: cfg.username || prev.username,
          verify_ssl: cfg.verify_ssl ?? true,
        }));
      }

      const [hostsRes, probsRes, histRes] = await Promise.all([
        api.get(`/zabbix/hosts?mode=${mode}`),
        api.get(`/zabbix/problems?mode=${mode}`),
        api.get(`/zabbix/history?mode=${mode}`),
      ]);
      setConfigured(hostsRes.configured);
      setHosts(hostsRes.hosts || []);
      setProblems(probsRes.problems || []);
      setHistory(
        (histRes.history || []).map((pt) => ({
          time: new Date(pt.clock * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          value: pt.value,
        }))
      );
    } catch (err) {
      setError(err.message || "Failed to query Zabbix API");
    }
  }, [mode]);

  useEffect(() => {
    setSelectedHostIds([]);
    loadZabbix();
  }, [loadZabbix]);

  const handleSaveConfig = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const payload = {
        url: form.url,
        verify_ssl: form.verify_ssl,
        ...(form.authMode === "token"
          ? { api_token: form.api_token }
          : { username: form.username, password: form.password }),
      };
      const saved = await api.put("/zabbix/config", payload);
      setConfig(saved);
      setFeedback("Zabbix API settings saved securely.");
    } catch (err) {
      setError(err.message || "Failed to save Zabbix config");
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setError("");
    setFeedback("");
    try {
      const res = await api.post("/zabbix/test");
      setFeedback(`${res.message} (Auth verified)`);
      await loadZabbix();
    } catch (err) {
      setError(err.message || "Zabbix connection test failed");
    } finally {
      setTesting(false);
    }
  };

  const toggleHost = (hostid) => {
    setSelectedHostIds((prev) =>
      prev.includes(hostid) ? prev.filter((id) => id !== hostid) : [...prev, hostid]
    );
  };

  const handleImportHosts = async () => {
    if (selectedHostIds.length === 0) return;
    setImporting(true);
    setError("");
    setFeedback("");
    try {
      const res = await api.post("/zabbix/import", {
        host_ids: selectedHostIds,
        mode,
      });
      setFeedback(
        `Imported ${res.imported_count} host(s) into ${mode.toUpperCase()} device inventory.`
      );
      setSelectedHostIds([]);
    } catch (err) {
      setError(err.message || "Import failed");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Zabbix API Integration</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Configure Zabbix JSON-RPC connection, discover &amp; import hosts, inspect problems, and review history
          </p>
        </div>

        <button
          type="button"
          onClick={loadZabbix}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-slate-200 hover:border-cyan-500/50"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync Zabbix
        </button>
      </div>

      {feedback && (
        <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* Connection Settings Card */}
      <div className="mb-6 rounded-xl border border-slate-800 bg-[#0B1220] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Zabbix JSON-RPC Connection Settings</h3>
          {config?.configured && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
              <CheckCircle2
                className={`h-3.5 w-3.5 ${
                  config.last_test_ok ? "text-emerald-400" : "text-slate-400"
                }`}
              />
              {config.last_test_message || "Configured"}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveConfig} className="grid grid-cols-1 gap-3 text-xs md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="mb-1 block text-slate-300">Zabbix Base URL</label>
            <input
              type="url"
              required
              value={form.url}
              onChange={(e) => setForm({ ...form, url: e.target.value })}
              placeholder="https://zabbix.enterprise.com"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>

          <div className="md:col-span-2">
            <label className="mb-1 block text-slate-300">Auth Method</label>
            <select
              value={form.authMode}
              onChange={(e) => setForm({ ...form, authMode: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            >
              <option value="token">API Token</option>
              <option value="credentials">Username / Pass</option>
            </select>
          </div>

          {form.authMode === "token" ? (
            <div className="md:col-span-4">
              <label className="mb-1 block text-slate-300">API Bearer Token</label>
              <input
                type="password"
                required
                value={form.api_token}
                onChange={(e) => setForm({ ...form, api_token: e.target.value })}
                placeholder={config?.has_token ? "•••••••••••••••• (stored)" : "Paste Zabbix API token"}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          ) : (
            <>
              <div className="md:col-span-2">
                <label className="mb-1 block text-slate-300">Username</label>
                <input
                  type="text"
                  required
                  value={form.username}
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
                />
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-slate-300">Password</label>
                <input
                  type="password"
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
                />
              </div>
            </>
          )}

          <div className="flex items-end gap-2 md:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              Save
            </button>
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-semibold text-slate-200 hover:border-cyan-500/50"
              title="Test Zabbix API connection"
            >
              <PlugZap className="h-3.5 w-3.5 text-cyan-400" />
              Test
            </button>
          </div>
        </form>
      </div>

      {/* Host Discovery & Import */}
      <div className="mb-6 rounded-xl border border-slate-800 bg-[#0B1220] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-white">Zabbix Monitored Hosts</h3>
              <DataModePill isDemo={isDemo} size="xs" />
            </div>
            <p className="text-xs text-slate-400">Select discovered hosts to import into Device Management</p>
          </div>
          <button
            type="button"
            onClick={handleImportHosts}
            disabled={importing || selectedHostIds.length === 0}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Import Selected ({selectedHostIds.length})
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">Select</th>
                <th className="py-2 pr-4">Host</th>
                <th className="py-2 pr-4">IP : Port</th>
                <th className="py-2 pr-4">Groups</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {!configured && !isDemo ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    Zabbix API is not configured for LIVE mode. Save credentials above or switch to DEMO mode.
                  </td>
                </tr>
              ) : hosts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    No hosts returned from Zabbix.
                  </td>
                </tr>
              ) : (
                hosts.map((h) => (
                  <tr key={h.hostid} className="hover:bg-slate-900/40">
                    <td className="py-2.5 pr-3">
                      <input
                        type="checkbox"
                        checked={selectedHostIds.includes(h.hostid)}
                        onChange={() => toggleHost(h.hostid)}
                      />
                    </td>
                    <td className="py-2.5 pr-4">
                      <p className="font-semibold text-white">{h.name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{h.host}</p>
                    </td>
                    <td className="py-2.5 pr-4 font-mono text-cyan-300">
                      {h.ip}:{h.port}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">{(h.groups || []).join(", ")}</td>
                    <td className="py-2.5">
                      <StatusBadge value={h.status} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Problems & History */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Active Zabbix Problems &amp; Alerts</h3>
            <DataModePill isDemo={isDemo} size="xs" />
          </div>
          <div className="space-y-2.5">
            {problems.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">No Zabbix problems retrieved.</p>
            ) : (
              problems.map((p) => (
                <div key={p.eventid} className="rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <SeverityBadge value={p.severity} />
                    <span className="font-mono text-[11px] text-slate-400">
                      {new Date(p.clock * 1000).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1.5 font-medium text-white">{p.name}</p>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    Event ID: {p.eventid} · Acknowledged: {p.acknowledged ? "Yes" : "No"}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Zabbix Monitoring History</h3>
            <DataModePill isDemo={isDemo} size="xs" />
          </div>
          {history.length > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" tick={{ fontSize: 11 }} />
                  <YAxis stroke="#64748b" tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={{ backgroundColor: "#0f172a", borderColor: "#334155", fontSize: "12px" }} />
                  <Line type="monotone" dataKey="value" name="Metric Value" stroke="#38bdf8" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-16 text-center text-xs text-slate-500">No Zabbix history samples available.</p>
          )}
        </div>
      </div>
    </div>
  );
}
