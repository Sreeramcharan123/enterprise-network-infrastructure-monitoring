import React, { useCallback, useEffect, useState } from "react";
import { Activity, Edit3, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

const EMPTY_FORM = {
  hostname: "",
  ip_address: "",
  device_type: "router",
  vendor: "Cisco",
  model: "Catalyst",
  location: "DC1-Core",
  vlan_ids_text: "1, 10",
  management_port: 22,
  availability_check_enabled: true,
  description: "",
  snmp: {
    enabled: true,
    version: "v2c",
    port: 161,
    community: "public",
    v3_username: "",
    v3_auth_protocol: "SHA",
    v3_auth_key: "",
    v3_priv_protocol: "AES",
    v3_priv_key: "",
  },
};

export function DevicesPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [devices, setDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [checkingId, setCheckingId] = useState(null);

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ mode });
      if (typeFilter) params.set("device_type", typeFilter);
      if (search.trim()) params.set("search", search.trim());
      const res = await api.get(`/devices?${params.toString()}`);
      setDevices(res);
    } catch (err) {
      setError(err.message || "Failed to load devices");
    } finally {
      setLoading(false);
    }
  }, [mode, typeFilter, search]);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEditModal = (dev) => {
    setEditingId(dev.id);
    setForm({
      hostname: dev.hostname,
      ip_address: dev.ip_address,
      device_type: dev.device_type,
      vendor: dev.vendor || "Generic",
      model: dev.model || "Standard",
      location: dev.location || "Core DC",
      vlan_ids_text: (dev.vlan_ids || [1]).join(", "),
      management_port: dev.management_port || 22,
      availability_check_enabled: dev.availability_check_enabled ?? true,
      description: dev.description || "",
      snmp: {
        enabled: dev.snmp?.enabled ?? true,
        version: dev.snmp?.version || "v2c",
        port: dev.snmp?.port || 161,
        community: dev.snmp?.community || "public",
        v3_username: dev.snmp?.v3_username || "",
        v3_auth_protocol: dev.snmp?.v3_auth_protocol || "SHA",
        v3_auth_key: dev.snmp?.v3_auth_key || "",
        v3_priv_protocol: dev.snmp?.v3_priv_protocol || "AES",
        v3_priv_key: dev.snmp?.v3_priv_key || "",
      },
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setFeedback("");
    try {
      const vlanIds = form.vlan_ids_text
        .split(",")
        .map((v) => parseInt(v.trim(), 10))
        .filter((n) => !Number.isNaN(n));

      const payload = {
        hostname: form.hostname.trim(),
        ip_address: form.ip_address.trim(),
        device_type: form.device_type,
        vendor: form.vendor.trim(),
        model: form.model.trim(),
        location: form.location.trim(),
        vlan_ids: vlanIds.length > 0 ? vlanIds : [1],
        management_port: Number(form.management_port),
        availability_check_enabled: form.availability_check_enabled,
        description: form.description,
        snmp: {
          ...form.snmp,
          port: Number(form.snmp.port),
          v3_username: form.snmp.v3_username || null,
          v3_auth_key: form.snmp.v3_auth_key || null,
          v3_priv_key: form.snmp.v3_priv_key || null,
        },
      };

      if (editingId) {
        await api.put(`/devices/${editingId}`, payload);
        setFeedback(`Updated device '${payload.hostname}'.`);
      } else {
        await api.post("/devices", { ...payload, is_demo: isDemo });
        setFeedback(`Added device '${payload.hostname}' to ${mode.toUpperCase()} inventory.`);
      }
      setModalOpen(false);
      await loadDevices();
    } catch (err) {
      setError(err.message || "Failed to save device");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (dev) => {
    if (!window.confirm(`Delete device '${dev.hostname}' (${dev.ip_address})?`)) return;
    setError("");
    try {
      await api.delete(`/devices/${dev.id}`);
      setFeedback(`Deleted '${dev.hostname}'.`);
      await loadDevices();
    } catch (err) {
      setError(err.message || "Delete failed");
    }
  };

  const handleCheckAvailability = async (dev) => {
    setCheckingId(dev.id);
    setError("");
    setFeedback("");
    try {
      const res = await api.post(`/devices/${dev.id}/check-availability`);
      setFeedback(`${dev.hostname}: ${res.message}`);
      await loadDevices();
    } catch (err) {
      setError(err.message || "Availability check failed");
    } finally {
      setCheckingId(null);
    }
  };

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Device Management &amp; SNMP Inventory</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Configure routers, switches, firewalls, and servers with SNMP v1/v2c/v3 and availability checks
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400"
        >
          <Plus className="h-4 w-4" />
          Add {isDemo ? "DEMO" : "Live"} Device
        </button>
      </div>

      {/* Filters */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search hostname, IP, vendor, location..."
            className="w-full rounded-lg border border-slate-800 bg-[#0B1220] py-2 pl-9 pr-3 text-xs text-white outline-none focus:border-cyan-500"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-slate-800 bg-[#0B1220] px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500"
        >
          <option value="">All Device Types</option>
          <option value="router">Routers</option>
          <option value="switch">Switches</option>
          <option value="firewall">Firewalls</option>
          <option value="server">Servers</option>
        </select>
        <button
          type="button"
          onClick={loadDevices}
          className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-[#0B1220] px-3 py-2 text-xs text-slate-300 hover:border-cyan-500/50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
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

      {/* Table */}
      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="px-4 py-3">Hostname / Vendor</th>
              <th className="px-4 py-3">IP Address</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">SNMP Config</th>
              <th className="px-4 py-3">VLANs</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Latency</th>
              <th className="px-4 py-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {devices.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-10 text-center text-slate-400">
                  No devices registered in {mode.toUpperCase()} mode. Click &quot;Add {isDemo ? "DEMO" : "Live"} Device&quot; to begin.
                </td>
              </tr>
            ) : (
              devices.map((dev) => (
                <tr key={dev.id} className="transition hover:bg-slate-900/40">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{dev.hostname}</span>
                      <DataModePill isDemo={dev.is_demo} size="xs" />
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {dev.vendor} {dev.model} · {dev.location}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-mono text-cyan-300">{dev.ip_address}</td>
                  <td className="px-4 py-3 capitalize text-slate-300">{dev.device_type}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-300">
                    {dev.snmp?.enabled
                      ? `${dev.snmp.version.toUpperCase()} :${dev.snmp.port}`
                      : "Disabled"}
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-indigo-300">
                    {(dev.vlan_ids || []).join(", ")}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={dev.status} />
                  </td>
                  <td className="px-4 py-3 font-mono text-slate-300">
                    {dev.last_latency_ms !== null && dev.last_latency_ms !== undefined
                      ? `${dev.last_latency_ms} ms`
                      : "-"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCheckAvailability(dev)}
                        disabled={checkingId === dev.id}
                        title="Check availability"
                        className="rounded-md border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <Activity className={`h-3.5 w-3.5 ${checkingId === dev.id ? "animate-pulse" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(dev)}
                        title="Edit device"
                        className="rounded-md border border-slate-700 bg-slate-800/70 p-1.5 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(dev)}
                        title="Delete device"
                        className="rounded-md border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        open={modalOpen}
        title={editingId ? "Edit Network Device" : `Add ${isDemo ? "DEMO" : "Live"} Network Device`}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-slate-300">Hostname *</label>
              <input
                type="text"
                required
                value={form.hostname}
                onChange={(e) => setForm({ ...form, hostname: e.target.value })}
                placeholder="core-rtr-02"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">IPv4 / IPv6 Address *</label>
              <input
                type="text"
                required
                value={form.ip_address}
                onChange={(e) => setForm({ ...form, ip_address: e.target.value })}
                placeholder="10.20.0.1"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-slate-300">Device Type</label>
              <select
                value={form.device_type}
                onChange={(e) => setForm({ ...form, device_type: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="router">Router</option>
                <option value="switch">Switch</option>
                <option value="firewall">Firewall</option>
                <option value="server">Server</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Vendor</label>
              <input
                type="text"
                required
                value={form.vendor}
                onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Model</label>
              <input
                type="text"
                required
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-slate-300">Location</label>
              <input
                type="text"
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">VLAN IDs (comma separated)</label>
              <input
                type="text"
                value={form.vlan_ids_text}
                onChange={(e) => setForm({ ...form, vlan_ids_text: e.target.value })}
                placeholder="1, 10, 20"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Management TCP Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={form.management_port}
                onChange={(e) => setForm({ ...form, management_port: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          {/* SNMP Configuration Section */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5">
            <div className="mb-3 flex items-center justify-between">
              <span className="font-semibold text-cyan-300">SNMP Polling Configuration</span>
              <label className="flex items-center gap-2 text-slate-300">
                <input
                  type="checkbox"
                  checked={form.snmp.enabled}
                  onChange={(e) =>
                    setForm({ ...form, snmp: { ...form.snmp, enabled: e.target.checked } })
                  }
                />
                Enable SNMP Polling
              </label>
            </div>

            {form.snmp.enabled && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-slate-300">SNMP Version</label>
                    <select
                      value={form.snmp.version}
                      onChange={(e) =>
                        setForm({ ...form, snmp: { ...form.snmp, version: e.target.value } })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
                    >
                      <option value="v1">SNMP v1</option>
                      <option value="v2c">SNMP v2c</option>
                      <option value="v3">SNMP v3 (AuthPriv)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-slate-300">UDP Port</label>
                    <input
                      type="number"
                      min={1}
                      max={65535}
                      value={form.snmp.port}
                      onChange={(e) =>
                        setForm({ ...form, snmp: { ...form.snmp, port: e.target.value } })
                      }
                      className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
                    />
                  </div>
                  {form.snmp.version !== "v3" && (
                    <div>
                      <label className="mb-1 block text-slate-300">Community String</label>
                      <input
                        type="text"
                        required
                        value={form.snmp.community}
                        onChange={(e) =>
                          setForm({ ...form, snmp: { ...form.snmp, community: e.target.value } })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
                      />
                    </div>
                  )}
                </div>

                {form.snmp.version === "v3" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-slate-300">v3 Username *</label>
                      <input
                        type="text"
                        required
                        value={form.snmp.v3_username}
                        onChange={(e) =>
                          setForm({ ...form, snmp: { ...form.snmp, v3_username: e.target.value } })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-300">Auth Protocol / Key</label>
                      <div className="flex gap-1.5">
                        <select
                          value={form.snmp.v3_auth_protocol}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              snmp: { ...form.snmp, v3_auth_protocol: e.target.value },
                            })
                          }
                          className="rounded-lg border border-slate-700 bg-[#060B14] px-2 py-2 text-white"
                        >
                          <option value="SHA">SHA</option>
                          <option value="SHA256">SHA256</option>
                          <option value="MD5">MD5</option>
                        </select>
                        <input
                          type="password"
                          placeholder="Auth passphrase"
                          value={form.snmp.v3_auth_key}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              snmp: { ...form.snmp, v3_auth_key: e.target.value },
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-2 py-2 text-white"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="mb-1 block text-slate-300">Priv Protocol / Key</label>
                      <div className="flex gap-1.5">
                        <select
                          value={form.snmp.v3_priv_protocol}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              snmp: { ...form.snmp, v3_priv_protocol: e.target.value },
                            })
                          }
                          className="rounded-lg border border-slate-700 bg-[#060B14] px-2 py-2 text-white"
                        >
                          <option value="AES">AES</option>
                          <option value="AES256">AES256</option>
                          <option value="DES">DES</option>
                        </select>
                        <input
                          type="password"
                          placeholder="Priv passphrase"
                          value={form.snmp.v3_priv_key}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              snmp: { ...form.snmp, v3_priv_key: e.target.value },
                            })
                          }
                          className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-2 py-2 text-white"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-slate-300">Description</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Role, rack location, or uplink notes"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {saving ? "Saving..." : editingId ? "Save Changes" : "Register Device"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
