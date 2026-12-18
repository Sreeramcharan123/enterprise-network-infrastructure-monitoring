import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Lock, ShieldCheck, UserPlus } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export function LoginPage() {
  const { login, register } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState("login");
  const [username, setUsername] = useState("nocadmin");
  const [password, setPassword] = useState("ChangeMe!Noc2026");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      if (tab === "login") {
        await login(username, password);
        navigate("/");
      } else {
        await register({
          username,
          email,
          password,
          full_name: fullName || "NOC Engineer",
          role: "operator",
        });
        setSuccess("Account registered! Signing you in...");
        await login(username, password);
        navigate("/");
      }
    } catch (err) {
      setError(err.message || "Authentication failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#060B14] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0B1220] p-7 shadow-2xl shadow-black/50">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-500/15 text-cyan-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-cyan-400">Enterprise NOC</p>
            <h1 className="text-lg font-bold text-white">Infrastructure &amp; Security Monitor</h1>
          </div>
        </div>

        <div className="mb-5 grid grid-cols-2 rounded-lg border border-slate-800 bg-[#060B14] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab("login");
              setError("");
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 transition ${
              tab === "login" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-white"
            }`}
          >
            <Lock className="h-3.5 w-3.5" />
            Sign In (JWT)
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("register");
              setUsername("");
              setPassword("");
              setError("");
            }}
            className={`flex items-center justify-center gap-1.5 rounded-md py-2 transition ${
              tab === "register" ? "bg-cyan-500/20 text-cyan-300" : "text-slate-400 hover:text-white"
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Register Operator
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}
        {success && (
          <div className="mb-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            {success}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Username</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="nocadmin"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
            />
          </div>

          {tab === "register" && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-300">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="operator@enterprise-noc.com"
                  className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">Password</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••••••"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white outline-none focus:border-cyan-500"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-lg bg-cyan-500 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
          >
            {submitting ? "Authenticating..." : tab === "login" ? "Sign In to NOC Console" : "Create Operator Account"}
          </button>
        </form>

        {tab === "login" && (
          <div className="mt-5 rounded-lg border border-slate-800 bg-[#060B14] p-3 text-[11px] text-slate-400">
            <p className="font-semibold text-slate-300">Default Development Admin (from .env.example):</p>
            <p className="mt-1 font-mono text-cyan-300">
              Username: nocadmin &nbsp;|&nbsp; Password: ChangeMe!Noc2026
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
