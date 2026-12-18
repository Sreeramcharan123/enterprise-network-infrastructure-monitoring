import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(() => {
    api.setToken(null);
    setUser(null);
  }, []);

  const refreshMe = useCallback(async () => {
    const token = api.getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const me = await api.get("/auth/me");
      setUser(me);
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    refreshMe();
    const onUnauth = () => logout();
    window.addEventListener("noc:unauthorized", onUnauth);
    return () => window.removeEventListener("noc:unauthorized", onUnauth);
  }, [refreshMe, logout]);

  const login = async (username, password) => {
    const res = await api.post("/auth/login", { username, password });
    api.setToken(res.access_token);
    setUser(res.user);
    return res.user;
  };

  const register = async (payload) => {
    return await api.post("/auth/register", payload);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
