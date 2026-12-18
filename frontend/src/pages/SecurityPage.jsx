import React, { useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Shield, ShieldAlert, Trash2 } from "lucide-react";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";
import { Modal } from "../components/Modal";
import { SeverityBadge, StatusBadge } from "../components/StatusBadge";

export function SecurityPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const [activeTab, setActiveTab] = useState("incidents");
  const [firewalls, setFirewalls] = useState([]);
  const [secIncidents, setSecIncidents] = useState([]);
  const [rules, setRules] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  const [secModalOpen, setSecModalOpen] = useState(false);
  const [secForm, setSecForm] = useState({
    title: "",
    category: "unauthorized_access",
    severity: "high",
    source_ip: "",
    target_hostname: "",
    description: "",
  });

  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    firewall_hostname: "",
    rule_name: "",
    action: "DENY",
    source_cidr: "0.0.0.0/0",
    destination_cidr: "10.0.0.0/8",
    port_protocol: "22/TCP",
    compliance_status: "compliant",
    audit_note: "",
  });

  const loadAll = useCallback(async () => {
    setError("");
    try {
      const [fw, inc, rls, evs] = await Promise.all([
        api.get(`/security/firewalls?mode=${mode}`),
        api.get(`/security/incidents?mode=${mode}`),
        api.get(`/security/rules?mode=${mode}`),
        api.get(`/security/events?mode=${mode}`),
      ]);
      setFirewalls(fw);
      setSecIncidents(inc);
      setRules(rls);
      setEvents(evs);
      if (fw.length > 0) {
        setRuleForm((prev) => ({ ...prev, firewall_hostname: prev.firewall_hostname || fw[0].hostname }));
      }
    } catch (err) {
      setError(err.message || "Failed to load security telemetry");
    }
  }, [mode]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleCreateSecIncident = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/security/incidents", { ...secForm, is_demo: isDemo });
      setSecModalOpen(false);
      setSecForm({
        title: "",
        category: "unauthorized_access",
        severity: "high",
        source_ip: "",
        target_hostname: "",
        description: "",
      });
      setFeedback("Security incident recorded.");
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleUpdateSecStatus = async (id, status) => {
    try {
      await api.patch(`/security/incidents/${id}`, { status });
      setFeedback(`Security incident marked ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleCreateRule = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/security/rules", { ...ruleForm, is_demo: isDemo });
      setRuleModalOpen(false);
      setFeedback("Firewall rule audit record created.");
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleRuleCompliance = async (rule, nextCompliance) => {
    try {
      await api.patch(`/security/rules/${rule.id}`, { compliance_status: nextCompliance });
      setFeedback(`Rule '${rule.rule_name}' updated to ${nextCompliance}.`);
      await loadAll();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleDeleteRule = async (ruleId) => {
    try {
      await api.delete(`/security/rules/${ruleId}`);
      await loadAll();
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
            <h2 className="text-xl font-bold text-white">Security Monitoring &amp; Firewall Compliance</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Firewall inventory, unauthorized access alerts, rule compliance audits, and SecOps event logs
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSecModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg bg-rose-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-400"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Security Alert
          </button>
          <button
            type="button"
            onClick={() => setRuleModalOpen(true)}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Rule Audit
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-slate-200"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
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

      {/* Tabs */}
      <div className="mb-4 flex flex-wrap gap-2 border-b border-slate-800 pb-3 text-xs font-semibold">
        {[
          { id: "incidents", label: `Security Incidents (${secIncidents.length})` },
          { id: "firewalls", label: `Firewall Inventory (${firewalls.length})` },
          { id: "rules", label: `Firewall Rule Audits (${rules.length})` },
          { id: "events", label: `Event Logs (${events.length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`rounded-lg px-3.5 py-2 transition ${
              activeTab === t.id
                ? "bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40"
                : "bg-[#0B1220] text-slate-400 hover:text-white"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "incidents" && (
        <div className="space-y-3">
          {secIncidents.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-10 text-center text-xs text-slate-400">
              No security incidents recorded in {mode.toUpperCase()} mode.
            </div>
          ) : (
            secIncidents.map((inc) => (
              <div key={inc.id} className="rounded-xl border border-slate-800 bg-[#0B1220] p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-4 w-4 text-rose-400" />
                      <h4 className="text-sm font-semibold text-white">{inc.title}</h4>
                      <SeverityBadge value={inc.severity} />
                      <StatusBadge value={inc.status} />
                      <DataModePill isDemo={inc.is_demo} size="xs" />
                    </div>
                    <p className="mt-1.5 text-slate-300">{inc.description}</p>
                    <p className="mt-1.5 font-mono text-[11px] text-slate-400">
                      Category: {inc.category} · Source IP: <span className="text-rose-300">{inc.source_ip}</span> · Target:{" "}
                      <span className="text-cyan-300">{inc.target_hostname || "-"}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {inc.status !== "contained" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateSecStatus(inc.id, "contained")}
                        className="rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25"
                      >
                        Contain
                      </button>
                    )}
                    {inc.status !== "resolved" && (
                      <button
                        type="button"
                        onClick={() => handleUpdateSecStatus(inc.id, "resolved")}
                        className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                      >
                        Resolve
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "firewalls" && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Firewall Hostname</th>
                <th className="px-4 py-3">Management IP</th>
                <th className="px-4 py-3">Vendor / Model</th>
                <th className="px-4 py-3">VLANs</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {firewalls.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No firewall devices found in {mode.toUpperCase()} inventory.
                  </td>
                </tr>
              ) : (
                firewalls.map((fw) => (
                  <tr key={fw.id}>
                    <td className="px-4 py-3 font-semibold text-white">
                      <span className="inline-flex items-center gap-2">
                        <Shield className="h-4 w-4 text-amber-400" />
                        {fw.hostname}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-cyan-300">{fw.ip_address}</td>
                    <td className="px-4 py-3 text-slate-300">
                      {fw.vendor} {fw.model}
                    </td>
                    <td className="px-4 py-3 font-mono text-indigo-300">{(fw.vlan_ids || []).join(", ")}</td>
                    <td className="px-4 py-3"><StatusBadge value={fw.status} /></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === "rules" && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Firewall / Rule</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Source → Dest</th>
                <th className="px-4 py-3">Port/Proto</th>
                <th className="px-4 py-3">Compliance</th>
                <th className="px-4 py-3">Audit Notes</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {rules.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    No firewall rule audits recorded.
                  </td>
                </tr>
              ) : (
                rules.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-white">{r.rule_name}</p>
                      <p className="font-mono text-[11px] text-slate-400">{r.firewall_hostname}</p>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-cyan-300">{r.action}</td>
                    <td className="px-4 py-3 font-mono text-slate-300">
                      {r.source_cidr} → {r.destination_cidr}
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-300">{r.port_protocol}</td>
                    <td className="px-4 py-3"><StatusBadge value={r.compliance_status} /></td>
                    <td className="px-4 py-3 text-slate-300">{r.audit_note || "-"}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <select
                          value={r.compliance_status}
                          onChange={(e) => handleToggleRuleCompliance(r, e.target.value)}
                          className="rounded border border-slate-700 bg-[#060B14] px-2 py-1 text-[11px] text-slate-200"
                        >
                          <option value="compliant">Compliant</option>
                          <option value="warning">Warning</option>
                          <option value="non_compliant">Non-Compliant</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(r.id)}
                          className="rounded border border-rose-500/30 bg-rose-500/10 p-1 text-rose-300 hover:bg-rose-500/20"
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
      )}

      {activeTab === "events" && (
        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#0B1220]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Severity</th>
                <th className="px-4 py-3">Event Type</th>
                <th className="px-4 py-3">Source / Device</th>
                <th className="px-4 py-3">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {events.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                    No security event logs recorded.
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-400">
                      {ev.timestamp ? new Date(ev.timestamp).toLocaleString() : "-"}
                    </td>
                    <td className="px-4 py-2.5"><SeverityBadge value={ev.severity} /></td>
                    <td className="px-4 py-2.5 font-mono text-cyan-300">{ev.event_type}</td>
                    <td className="px-4 py-2.5 font-mono text-slate-300">
                      {ev.device_hostname || ev.source_ip || ev.actor || "-"}
                    </td>
                    <td className="px-4 py-2.5 text-slate-200">{ev.message}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Security Incident Modal */}
      <Modal open={secModalOpen} title="Log Security Alert / Incident" onClose={() => setSecModalOpen(false)}>
        <form onSubmit={handleCreateSecIncident} className="space-y-3 text-xs">
          <div>
            <label className="mb-1 block text-slate-300">Title *</label>
            <input
              type="text"
              required
              value={secForm.title}
              onChange={(e) => setSecForm({ ...secForm, title: e.target.value })}
              placeholder="Unauthorized SSH attempt on core firewall"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Category</label>
              <select
                value={secForm.category}
                onChange={(e) => setSecForm({ ...secForm, category: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="unauthorized_access">Unauthorized Access</option>
                <option value="port_scan">Port Scan / Recon</option>
                <option value="policy_violation">Policy Violation</option>
                <option value="ddos_anomaly">Traffic / DDoS Anomaly</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Severity</label>
              <select
                value={secForm.severity}
                onChange={(e) => setSecForm({ ...secForm, severity: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Source IP *</label>
              <input
                type="text"
                required
                value={secForm.source_ip}
                onChange={(e) => setSecForm({ ...secForm, source_ip: e.target.value })}
                placeholder="203.0.113.42"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Target Hostname</label>
              <input
                type="text"
                value={secForm.target_hostname}
                onChange={(e) => setSecForm({ ...secForm, target_hostname: e.target.value })}
                placeholder="edge-fw-01"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-slate-300">Description *</label>
            <textarea
              required
              rows={3}
              value={secForm.description}
              onChange={(e) => setSecForm({ ...secForm, description: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSecModalOpen(false)} className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-rose-500 px-4 py-2 font-semibold text-white hover:bg-rose-400">
              Record Security Alert
            </button>
          </div>
        </form>
      </Modal>

      {/* Firewall Rule Audit Modal */}
      <Modal open={ruleModalOpen} title="Add Firewall Rule Audit Record" onClose={() => setRuleModalOpen(false)}>
        <form onSubmit={handleCreateRule} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Firewall Hostname *</label>
              <input
                type="text"
                required
                value={ruleForm.firewall_hostname}
                onChange={(e) => setRuleForm({ ...ruleForm, firewall_hostname: e.target.value })}
                placeholder="edge-fw-01"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Rule Name *</label>
              <input
                type="text"
                required
                value={ruleForm.rule_name}
                onChange={(e) => setRuleForm({ ...ruleForm, rule_name: e.target.value })}
                placeholder="ALLOW-BASTION-SSH"
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Action</label>
              <select
                value={ruleForm.action}
                onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="ALLOW">ALLOW</option>
                <option value="DENY">DENY</option>
                <option value="DROP">DROP</option>
                <option value="LOG">LOG</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Port / Proto</label>
              <input
                type="text"
                required
                value={ruleForm.port_protocol}
                onChange={(e) => setRuleForm({ ...ruleForm, port_protocol: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Compliance</label>
              <select
                value={ruleForm.compliance_status}
                onChange={(e) => setRuleForm({ ...ruleForm, compliance_status: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="compliant">Compliant</option>
                <option value="warning">Warning</option>
                <option value="non_compliant">Non-Compliant</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Source CIDR</label>
              <input
                type="text"
                required
                value={ruleForm.source_cidr}
                onChange={(e) => setRuleForm({ ...ruleForm, source_cidr: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Destination CIDR</label>
              <input
                type="text"
                required
                value={ruleForm.destination_cidr}
                onChange={(e) => setRuleForm({ ...ruleForm, destination_cidr: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-slate-300">Audit Note</label>
            <input
              type="text"
              value={ruleForm.audit_note}
              onChange={(e) => setRuleForm({ ...ruleForm, audit_note: e.target.value })}
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRuleModalOpen(false)} className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400">
              Save Rule Audit
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
