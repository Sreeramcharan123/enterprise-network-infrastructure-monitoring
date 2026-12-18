import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  useEdgesState,
  useNodesState,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  Activity,
  AlertTriangle,
  Cpu,
  HardDrive,
  Link2,
  Plus,
  RefreshCw,
  Router,
  Save,
  Server,
  Shield,
  Split,
  Trash2,
  X,
} from "lucide-react";
import { useDataMode } from "../context/DataModeContext";
import { api } from "../services/api";
import { DataModeBanner, DataModePill } from "../components/DemoBadge";
import { Modal } from "../components/Modal";
import { StatusBadge } from "../components/StatusBadge";

const TYPE_ICONS = {
  router: Router,
  switch: Split,
  firewall: Shield,
  server: Server,
};

const STATUS_BORDER = {
  online: "border-emerald-500/60 shadow-emerald-500/10",
  degraded: "border-amber-500/70 shadow-amber-500/15",
  offline: "border-rose-500/70 shadow-rose-500/20",
  unknown: "border-slate-600",
};

function NetworkNode({ data, selected }) {
  const Icon = TYPE_ICONS[data.device_type] || Server;
  const borderCls = STATUS_BORDER[data.status] || STATUS_BORDER.unknown;
  const dotCls =
    data.status === "online"
      ? "bg-emerald-400"
      : data.status === "degraded"
      ? "bg-amber-400"
      : data.status === "offline"
      ? "bg-rose-500"
      : "bg-slate-400";

  return (
    <div
      className={`min-w-[205px] rounded-xl border-2 bg-[#0B1220] px-3.5 py-2.5 shadow-xl transition ${borderCls} ${
        selected ? "ring-2 ring-cyan-400" : ""
      }`}
    >
      <Handle type="target" position={Position.Top} className="!h-2.5 !w-2.5 !bg-cyan-400" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-cyan-400">
            <Icon className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-white">{data.hostname}</p>
            <p className="font-mono text-[10px] text-slate-400">{data.ip_address}</p>
          </div>
        </div>
        <span className={`mt-1 h-2.5 w-2.5 rounded-full ${dotCls}`} title={data.status} />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1">
        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
          {data.device_type}
        </span>
        {(data.vlan_ids || []).slice(0, 3).map((vid) => (
          <span
            key={vid}
            className="rounded border border-indigo-500/30 bg-indigo-500/10 px-1.5 py-0.5 font-mono text-[10px] text-indigo-300"
          >
            VLAN {vid}
          </span>
        ))}
      </div>

      {(data.cpu_pct !== null && data.cpu_pct !== undefined) && (
        <div className="mt-2 flex items-center justify-between border-t border-slate-800 pt-1.5 font-mono text-[10px] text-slate-400">
          <span>CPU {data.cpu_pct}%</span>
          <span>MEM {data.memory_pct ?? "-"}%</span>
        </div>
      )}
      <Handle type="source" position={Position.Bottom} className="!h-2.5 !w-2.5 !bg-cyan-400" />
    </div>
  );
}

const nodeTypes = { networkNode: NetworkNode };

export function TopologyPage() {
  const { mode, isDemo, setMode } = useDataMode();
  const navigate = useNavigate();

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [vlans, setVlans] = useState([]);
  const [selectedVlan, setSelectedVlan] = useState("all");
  const [selectedNode, setSelectedNode] = useState(null);
  const [selectedEdge, setSelectedEdge] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkForm, setLinkForm] = useState({
    source_device_id: "",
    target_device_id: "",
    source_interface: "Gi0/1",
    target_interface: "Gi0/1",
    link_type: "fiber_10g",
    bandwidth_mbps: 10000,
    vlan_id: 10,
    vlan_name: "VLAN-10-MGMT",
    status: "up",
  });

  const loadTopology = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await api.get(`/topology?mode=${mode}`);
      setNodes(data.nodes || []);
      const mappedEdges = (data.edges || []).map((e) => {
        const stroke =
          e.status === "down" ? "#f43f5e" : e.status === "degraded" ? "#f59e0b" : "#38bdf8";
        return {
          id: e.id,
          source: e.source,
          target: e.target,
          animated: e.status === "up",
          label: `VLAN ${e.vlan_id} · ${e.bandwidth_mbps >= 1000 ? `${e.bandwidth_mbps / 1000}G` : `${e.bandwidth_mbps}M`}`,
          data: e,
          style: {
            stroke,
            strokeWidth: 2,
            strokeDasharray: e.status === "down" ? "5,5" : undefined,
          },
          labelStyle: { fill: "#cbd5e1", fontSize: 10, fontFamily: "monospace" },
          labelBgStyle: { fill: "#0b1220", fillOpacity: 0.9 },
          markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        };
      });
      setEdges(mappedEdges);
      setVlans(data.vlans || []);
      if ((data.nodes || []).length >= 2) {
        setLinkForm((prev) => ({
          ...prev,
          source_device_id: prev.source_device_id || data.nodes[0].id,
          target_device_id: prev.target_device_id || data.nodes[1].id,
        }));
      }
    } catch (err) {
      setError(err.message || "Failed to load topology");
    } finally {
      setLoading(false);
    }
  }, [mode, setNodes, setEdges]);

  useEffect(() => {
    setSelectedNode(null);
    setSelectedEdge(null);
    setSelectedVlan("all");
    loadTopology();
  }, [loadTopology]);

  const filteredNodes = useMemo(() => {
    if (selectedVlan === "all") return nodes;
    const vid = Number(selectedVlan);
    return nodes.filter((n) => (n.data?.vlan_ids || []).includes(vid));
  }, [nodes, selectedVlan]);

  const filteredEdges = useMemo(() => {
    if (selectedVlan === "all") return edges;
    const vid = Number(selectedVlan);
    const visibleIds = new Set(filteredNodes.map((n) => n.id));
    return edges.filter(
      (e) => (e.data?.vlan_id === vid || true) && visibleIds.has(e.source) && visibleIds.has(e.target)
    );
  }, [edges, filteredNodes, selectedVlan]);

  const handleSaveLayout = async () => {
    setSaving(true);
    setMessage("");
    setError("");
    try {
      await api.put("/topology/positions", {
        positions: nodes.map((n) => ({
          device_id: n.id,
          x: n.position.x,
          y: n.position.y,
        })),
      });
      setMessage("Topology node coordinates saved to MongoDB.");
    } catch (err) {
      setError(err.message || "Failed to save layout");
    } finally {
      setSaving(false);
    }
  };

  const handleCreateLink = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/topology/links", {
        ...linkForm,
        bandwidth_mbps: Number(linkForm.bandwidth_mbps),
        vlan_id: Number(linkForm.vlan_id),
        is_demo: isDemo,
      });
      setLinkModalOpen(false);
      setMessage("Device-to-device topology link created.");
      await loadTopology();
    } catch (err) {
      setError(err.message || "Failed to create link");
    }
  };

  const handleDeleteLink = async (linkId) => {
    try {
      await api.delete(`/topology/links/${linkId}`);
      setSelectedEdge(null);
      setMessage("Topology link deleted.");
      await loadTopology();
    } catch (err) {
      setError(err.message || "Failed to delete link");
    }
  };

  const handlePollSelectedDevice = async (deviceId) => {
    try {
      await api.post(`/monitoring/poll/${deviceId}`);
      setMessage("SNMP poll completed; node metrics updated.");
      await loadTopology();
    } catch (err) {
      setError(err.message || "Poll failed");
    }
  };

  return (
    <div>
      <DataModeBanner isDemo={isDemo} onSwitchMode={setMode} />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-white">Interactive Network Topology</h2>
            <DataModePill isDemo={isDemo} />
          </div>
          <p className="text-xs text-slate-400">
            Click any device to inspect telemetry &amp; VLANs. Drag nodes and save layout positions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedVlan}
            onChange={(e) => setSelectedVlan(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs text-slate-200 outline-none focus:border-cyan-500"
          >
            <option value="all">All VLANs ({vlans.length})</option>
            {vlans.map((vid) => (
              <option key={vid} value={String(vid)}>
                VLAN {vid}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setLinkModalOpen(true)}
            disabled={nodes.length < 2}
            className="flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-2 text-xs font-semibold text-cyan-300 transition hover:bg-cyan-500/25 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Link
          </button>

          <button
            type="button"
            onClick={handleSaveLayout}
            disabled={saving || nodes.length === 0}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs font-medium text-slate-200 transition hover:border-emerald-500/50 hover:text-emerald-300 disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Layout"}
          </button>

          <button
            type="button"
            onClick={loadTopology}
            className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0B1220] px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>
      </div>

      {message && (
        <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className={`h-[620px] overflow-hidden rounded-xl border border-slate-800 bg-[#070D19] ${selectedNode || selectedEdge ? "lg:col-span-8" : "lg:col-span-12"}`}>
          {filteredNodes.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <Link2 className="mb-3 h-8 w-8 text-slate-600" />
              <p className="text-sm font-medium text-slate-300">No network devices in {mode.toUpperCase()} topology</p>
              <p className="mt-1 text-xs text-slate-500">Add devices in Device Management or switch to DEMO mode.</p>
              <button
                type="button"
                onClick={() => navigate("/devices")}
                className="mt-4 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                Go to Device Management
              </button>
            </div>
          ) : (
            <ReactFlow
              nodes={filteredNodes}
              edges={filteredEdges}
              nodeTypes={nodeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={(_, node) => {
                setSelectedEdge(null);
                setSelectedNode(node.data);
              }}
              onEdgeClick={(_, edge) => {
                setSelectedNode(null);
                setSelectedEdge(edge.data);
              }}
              fitView
            >
              <Background color="#1e293b" gap={20} />
              <Controls />
              <MiniMap nodeColor="#38bdf8" maskColor="rgba(6, 11, 20, 0.75)" />
            </ReactFlow>
          )}
        </div>

        {/* Device Inspector Drawer */}
        {selectedNode && (
          <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4 lg:col-span-4">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-white">{selectedNode.hostname}</h3>
                  <StatusBadge value={selectedNode.status} />
                </div>
                <p className="mt-0.5 font-mono text-xs text-cyan-400">{selectedNode.ip_address}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-500">Type / Vendor</p>
                  <p className="mt-1 font-medium capitalize text-slate-200">
                    {selectedNode.device_type} · {selectedNode.vendor}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                  <p className="text-[10px] uppercase text-slate-500">Location</p>
                  <p className="mt-1 font-medium text-slate-200">{selectedNode.location || "-"}</p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                  <p className="flex items-center gap-1 text-[10px] uppercase text-slate-500">
                    <Cpu className="h-3 w-3" /> CPU Load
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {selectedNode.cpu_pct !== null && selectedNode.cpu_pct !== undefined ? `${selectedNode.cpu_pct}%` : "N/A"}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
                  <p className="flex items-center gap-1 text-[10px] uppercase text-slate-500">
                    <HardDrive className="h-3 w-3" /> Memory
                  </p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {selectedNode.memory_pct !== null && selectedNode.memory_pct !== undefined ? `${selectedNode.memory_pct}%` : "N/A"}
                  </p>
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <p className="text-[10px] uppercase text-slate-500">Assigned VLANs</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {(selectedNode.vlan_ids || []).map((vid) => (
                    <span
                      key={vid}
                      className="rounded border border-indigo-500/30 bg-indigo-500/15 px-2 py-0.5 font-mono text-xs text-indigo-300"
                    >
                      VLAN {vid}
                    </span>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                <p className="text-[10px] uppercase text-slate-500">Traffic &amp; Latency</p>
                <p className="mt-1 font-mono text-xs text-slate-300">
                  In: {selectedNode.in_traffic_mbps ?? "N/A"} Mbps &nbsp;|&nbsp; Out:{" "}
                  {selectedNode.out_traffic_mbps ?? "N/A"} Mbps
                </p>
                <p className="mt-1 font-mono text-xs text-slate-400">
                  Latency: {selectedNode.last_latency_ms !== null && selectedNode.last_latency_ms !== undefined ? `${selectedNode.last_latency_ms} ms` : "N/A"}
                </p>
              </div>

              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => handlePollSelectedDevice(selectedNode.id)}
                  className="flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                >
                  <Activity className="h-3.5 w-3.5" />
                  Poll Device Now (SNMP)
                </button>
                <button
                  type="button"
                  onClick={() => navigate("/incidents")}
                  className="flex items-center justify-center gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/20"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Open Incident Console
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Selected Link Drawer */}
        {selectedEdge && (
          <div className="rounded-xl border border-slate-800 bg-[#0B1220] p-4 lg:col-span-4">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">Link Connection Details</h3>
                <p className="font-mono text-xs text-cyan-400">
                  {selectedEdge.source_interface} ↔ {selectedEdge.target_interface}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedEdge(null)}
                className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-2.5 text-xs">
              <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                <span className="text-slate-400">Status</span>
                <StatusBadge value={selectedEdge.status} />
              </div>
              <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                <span className="text-slate-400">VLAN</span>
                <span className="font-mono text-indigo-300">
                  {selectedEdge.vlan_id} ({selectedEdge.vlan_name})
                </span>
              </div>
              <div className="flex justify-between rounded-lg border border-slate-800 bg-slate-900/50 p-2.5">
                <span className="text-slate-400">Link Type / Speed</span>
                <span className="font-mono text-slate-200">
                  {selectedEdge.link_type} · {selectedEdge.bandwidth_mbps} Mbps
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteLink(selectedEdge.id)}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Link
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Topology Link Modal */}
      <Modal open={linkModalOpen} title="Create Device-to-Device Link" onClose={() => setLinkModalOpen(false)}>
        <form onSubmit={handleCreateLink} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Source Device</label>
              <select
                value={linkForm.source_device_id}
                onChange={(e) => setLinkForm({ ...linkForm, source_device_id: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.data.hostname} ({n.data.ip_address})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Target Device</label>
              <select
                value={linkForm.target_device_id}
                onChange={(e) => setLinkForm({ ...linkForm, target_device_id: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                {nodes.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.data.hostname} ({n.data.ip_address})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Source Interface</label>
              <input
                type="text"
                required
                value={linkForm.source_interface}
                onChange={(e) => setLinkForm({ ...linkForm, source_interface: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Target Interface</label>
              <input
                type="text"
                required
                value={linkForm.target_interface}
                onChange={(e) => setLinkForm({ ...linkForm, target_interface: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">Link Type</label>
              <select
                value={linkForm.link_type}
                onChange={(e) => setLinkForm({ ...linkForm, link_type: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="fiber_10g">Fiber 10G</option>
                <option value="ethernet_1g">Ethernet 1G</option>
                <option value="trunk">802.1Q Trunk</option>
                <option value="vpn_tunnel">VPN Tunnel</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Bandwidth (Mbps)</label>
              <input
                type="number"
                min={1}
                value={linkForm.bandwidth_mbps}
                onChange={(e) => setLinkForm({ ...linkForm, bandwidth_mbps: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">Status</label>
              <select
                value={linkForm.status}
                onChange={(e) => setLinkForm({ ...linkForm, status: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              >
                <option value="up">UP</option>
                <option value="degraded">DEGRADED</option>
                <option value="down">DOWN</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-slate-300">VLAN ID (1-4094)</label>
              <input
                type="number"
                min={1}
                max={4094}
                value={linkForm.vlan_id}
                onChange={(e) => setLinkForm({ ...linkForm, vlan_id: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 font-mono text-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-slate-300">VLAN Name</label>
              <input
                type="text"
                required
                value={linkForm.vlan_name}
                onChange={(e) => setLinkForm({ ...linkForm, vlan_name: e.target.value })}
                className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={() => setLinkModalOpen(false)}
              className="rounded-lg border border-slate-700 px-4 py-2 text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 hover:bg-cyan-400"
            >
              Create Link
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
