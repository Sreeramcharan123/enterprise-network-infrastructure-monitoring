import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, MessageSquarePlus, Plus, RefreshCw } from "lucide-react";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";
import { Modal } from "../components/Modal";
import { SeverityBadge, StatusBadge } from "../components/StatusBadge";

export function IncidentsPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [incidents, setIncidents] = useState([]);
  const [devices, setDevices] = useState([]);
  const [selected, setSelected] = useState(null);
  const [statusFilter, setStatusFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [noteText, setNoteText] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    title: "",
    description: "",
    severity: "high",
    device_id: "",
    assigned_to: "noc-tier1",
    category: "network",
  });

  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveForm, setResolveForm] = useState({
    resolution_summary: "",
    root_cause: "",
  });

  const loadData = useCallback(async () => {
    setError("");
    try {
      const params = new URLSearchParams({ mode });
      if (statusFilter) params.set("status", statusFilter);
      if (severityFilter) params.set("severity", severityFilter);
      const [incRes, devRes] = await Promise.all([
        api.get(`/incidents?${params.toString()}`),
        api.get(`/devices?mode=${mode}`),
      ]);
      setIncidents(incRes);
      setDevices(devRes);
      setSelected((prev) => {
        if (prev) {
          const match = incRes.find((i) => i.id === prev.id);
          if (match) return match;
        }
        return incRes[0] || null;
      });
    } catch (err) {
      setError(err.message || "Failed to load incidents");
    }
  }, [mode, statusFilter, severityFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const created = await api.post("/incidents", {
        ...createForm,
        device_id: createForm.device_id || null,
        is_demo: isDemo,
      });
      setCreateOpen(false);
      setCreateForm({
        title: "",
        description: "",
        severity: "high",
        device_id: "",
        assigned_to: "noc-tier1",
        category: "network",
      });
      setSelected(created);
      setFeedback(`Incident '${created.title}' created.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selected || !noteText.trim()) return;
    setError("");
    try {
      const updated = await api.post(`/incidents/${selected.id}/notes`, { note: noteText.trim() });
      setNoteText("");
      setSelected(updated);
      setFeedback("Troubleshooting note appended.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStatusChange = async (nextStatus) => {
    if (!selected) return;
    try {
      const updated = await api.patch(`/incidents/${selected.id}`, { status: nextStatus });
      setSelected(updated);
      setFeedback(`Status updated to ${nextStatus.toUpperCase()}.`);
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    if (!selected) return;
    try {
      const updated = await api.post(`/incidents/${selected.id}/resolve`, resolveForm);
      setResolveOpen(false);
      setResolveForm({ resolution_summary: "", root_cause: "" });
      setSelected(updated);
      setFeedback("Incident resolved and logged in history.");
      await loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Incident Management &amp; Response</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Create incidents, assign severity, collaborate on troubleshooting notes, resolve, and audit history
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#0B1220] px-3 py-2 text-xs text-slate-200"
          >
            <option value="">All Statuses</option>
            <option value="open">Open</option>
            <option value="investigating">Investigating</option>
            <option value="mitigated">Mitigated</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-lg border border-slate-800 bg-[#0B1220] px-3 py-2 text-xs text-slate-200"
          >
            <option value="">All Severities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Create Incident
          </button>
          <button
            type="button"
            onClick={loadData}
            className="rounded-lg border border-slate-800 bg-[#0B1220] p-2 text-slate-300 hover:border-cyan-500/40"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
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

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Incident Queue & History List */}
        <div className="space-y-2.5 lg:col-span-5">
          {incidents.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-10 text-center text-xs text-slate-400">
              No incidents match your filters in {mode.toUpperCase()} mode.
            </div>
          ) : (
            incidents.map((inc) => {
              const active = selected?.id === inc.id;
              return (
                <div
                  key={inc.id}
                  onClick={() => setSelected(inc)}
                  className={`cursor-pointer rounded-xl border p-3.5 transition ${
                    active
                      ? "border-cyan-500/60 bg-cyan-500/10"
                      : "border-slate-800 bg-[#0B1220] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SeverityBadge value={inc.severity} />
                      <StatusBadge value={inc.status} />
                    </div>
                    <DataModePill isDemo={inc.is_demo} size="xs" />
                  </div>
                  <h4 className="mt-2 text-sm font-semibold text-white">{inc.title}</h4>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{inc.description}</p>
                  <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-slate-500">
                    <span>{inc.device_hostname || "General"}</span>
                    <span>{inc.created_at ? new Date(inc.created_at).toLocaleString() : ""}</span>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Incident Workbench */}
        <div className="lg:col-span-7">
          {selected ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <SeverityBadge value={selected.severity} />
                    <StatusBadge value={selected.status} />
                    <DataModePill isDemo={selected.is_demo} size="xs" />
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-white">{selected.title}</h3>
                  <p className="mt-1 text-xs text-slate-400">
                    Device: <span className="font-mono text-cyan-300">{selected.device_hostname || "Infrastructure"}</span>{" "}
                    · Assignee: <span className="text-slate-200">{selected.assigned_to}</span> · Category:{" "}
                    <span className="capitalize text-slate-200">{selected.category}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selected.status}
                    onChange={(e) => handleStatusChange(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#060B14] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="open">Open</option>
                    <option value="investigating">Investigating</option>
                    <option value="mitigated">Mitigated</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  {selected.status !== "resolved" && selected.status !== "closed" && (
                    <button
                      type="button"
                      onClick={() => setResolveOpen(true)}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Resolve
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 rounded-lg border border-slate-800 bg-slate-900/50 p-3 text-xs text-slate-200">
                {selected.description}
              </div>

              {selected.resolution_summary && (
                <div className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <p className="font-semibold text-emerald-300">Resolution Summary</p>
                  <p className="mt-1 text-emerald-100">{selected.resolution_summary}</p>
                  {selected.root_cause && (
                    <p className="mt-1 text-emerald-200/80">Root Cause: {selected.root_cause}</p>
                  )}
                </div>
              )}

              {/* Troubleshooting Notes Timeline */}
              <div className="mt-5">
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Troubleshooting Notes &amp; History ({(selected.notes || []).length})
                </h4>
                <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                  {(selected.notes || []).length === 0 ? (
                    <p className="text-xs text-slate-500">No troubleshooting notes added yet.</p>
                  ) : (
                    selected.notes.map((n, idx) => (
                      <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs">
                        <div className="flex items-center justify-between text-[11px] text-slate-400">
                          <span className="font-semibold text-cyan-300">{n.author}</span>
                          <span className="font-mono">
                            {n.created_at ? new Date(n.created_at).toLocaleString() : ""}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-200">{n.note}</p>
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleAddNote} className="mt-4 flex gap-2">
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add troubleshooting observation, traceroute result, or mitigation step..."
                    className="flex-1 rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-xs text-white outline-none focus:border-cyan-500"
                  />
                  <button
                    type="submit"
                    disabled={!noteText.trim()}
                    className="flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Add Note
                  </button>
                </form>
              </div>
            </div>
          ) : (
            <div className="flex h-72 items-center justify-center rounded-xl border border-slate-800 bg-[#0B1220] text-xs text-slate-500">
              Select an incident from the list to inspect details and troubleshooting notes.
            </div>
          )}
        </div>
      </div>

      {/* Create Incident Modal */}
      <Modal open={createOpen} title="Create NOC Incident" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-300">Incident Title *</label>
            <input
              type="text"
              required
              value={createForm.title}
              onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
              placeholder="Core Switch High Packet Loss"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Severity</label>
              <select
                value={createForm.severity}
                onChange={(e) => setCreateForm({ ...createForm, severity: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Affected Device</label>
              <select
                value={createForm.device_id}
                onChange={(e) => setCreateForm({ ...createForm, device_id: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="">General / Infrastructure</option>
                {devices.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.hostname} ({d.ip_address})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Assignee</label>
              <input
                type="text"
                value={createForm.assigned_to}
                onChange={(e) => setCreateForm({ ...createForm, assigned_to: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Category</label>
              <input
                type="text"
                value={createForm.category}
                onChange={(e) => setCreateForm({ ...createForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-slate-300">Description *</label>
            <textarea
              required
              rows={3}
              value={createForm.description}
              onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400">
              Create Incident
            </button>
          </div>
        </form>
      </Modal>

      {/* Resolve Incident Modal */}
      <Modal open={resolveOpen} title="Resolve Incident" onClose={() => setResolveOpen(false)}>
        <form onSubmit={handleResolve} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-300">Resolution Summary *</label>
            <textarea
              required
              rows={3}
              value={resolveForm.resolution_summary}
              onChange={(e) => setResolveForm({ ...resolveForm, resolution_summary: e.target.value })}
              placeholder="Replaced faulty SFP+ transceiver on Te1/0/1; link errors cleared."
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-slate-300">Root Cause</label>
            <input
              type="text"
              value={resolveForm.root_cause}
              onChange={(e) => setResolveForm({ ...resolveForm, root_cause: e.target.value })}
              placeholder="Optical module degradation"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setResolveOpen(false)} className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-emerald-500 px-4 py-2 font-semibold text-slate-950 hover:bg-emerald-400">
              Confirm Resolution
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
