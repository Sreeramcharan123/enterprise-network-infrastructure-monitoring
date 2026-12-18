import React, { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  FileBarChart2,
  FlaskConical,
  LayoutDashboard,
  LogOut,
  Menu,
  Network,
  Radio,
  Server,
  ShieldAlert,
  Workflow,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useDataMode } from "../context/DataModeContext";

const NAV_ITEMS = [
  { to: "/", label: "NOC Dashboard", icon: LayoutDashboard, end: true },
  { to: "/topology", label: "Network Topology", icon: Network },
  { to: "/devices", label: "Device Management", icon: Server },
  { to: "/monitoring", label: "Network Monitoring", icon: Activity },
  { to: "/zabbix", label: "Zabbix Integration", icon: Workflow },
  { to: "/security", label: "Security Monitoring", icon: ShieldAlert },
  { to: "/incidents", label: "Incident Management", icon: AlertTriangle },
  { to: "/reports", label: "Reports & Export", icon: FileBarChart2 },
];

export function Layout() {
  const { user, logout } = useAuth();
  const { mode, isDemo, setMode } = useDataMode();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    let active = true;
    fetch("/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && data) setHealth(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen bg-[#060B14] text-slate-100">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/70 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-800/80 bg-[#0B1220] transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">Enterprise NOC</p>
              <p className="text-[11px] text-slate-400">Infra &amp; SecOps</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 lg:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? "border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 shadow-sm"
                    : "border border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{label}</span>
            </NavLink>
          ))}

          <div className="pt-4">
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">
              Developer &amp; API
            </p>
            <a
              href="http://127.0.0.1:8000/docs"
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition hover:bg-slate-800/60 hover:text-cyan-300"
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              <span>Swagger API Docs</span>
            </a>
          </div>
        </nav>

        <div className="border-t border-slate-800/80 p-3 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Backend Status</span>
              <span className="flex items-center gap-1.5 font-mono text-[11px] text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                {health ? health.status : "online"}
              </span>
            </div>
            {health?.database_backend && (
              <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>DB Engine</span>
                <span className="font-mono text-slate-300">{health.database_backend}</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#0B1220]/90 px-4 backdrop-blur-md lg:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg border border-slate-800 p-2 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <h1 className="text-sm font-semibold text-white">
                Enterprise Network Infrastructure &amp; Security Monitoring
              </h1>
              <p className="text-[11px] text-slate-400">
                Real-time SNMP Telemetry • Zabbix Sync • Firewall &amp; Incident Operations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* LIVE vs DEMO switcher */}
            <div
              className="flex items-center rounded-lg border border-slate-700/80 bg-[#060B14] p-0.5 text-xs"
              role="group"
              aria-label="Telemetry data mode"
            >
              <button
                type="button"
                onClick={() => setMode("live")}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-semibold transition ${
                  !isDemo
                    ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Radio className="h-3.5 w-3.5" />
                LIVE
              </button>
              <button
                type="button"
                onClick={() => setMode("demo")}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-semibold transition ${
                  isDemo
                    ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <FlaskConical className="h-3.5 w-3.5" />
                DEMO
              </button>
            </div>

            {/* User badge */}
            <div className="hidden items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 sm:flex">
              <div className="text-right">
                <p className="text-xs font-semibold text-white">{user?.username}</p>
                <p className="text-[10px] uppercase tracking-wider text-cyan-400">{user?.role}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-2 text-xs font-medium text-slate-300 transition hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-300"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden md:inline">Logout</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">
          <Outlet context={{ mode, isDemo }} />
        </main>
      </div>
    </div>
  );
}
