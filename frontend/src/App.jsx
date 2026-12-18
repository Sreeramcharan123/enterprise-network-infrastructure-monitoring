import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { DataModeProvider } from "./context/DataModeContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { Layout } from "./components/Layout";
import { LoginPage } from "./pages/LoginPage";
import { DashboardPage } from "./pages/DashboardPage";
import { TopologyPage } from "./pages/TopologyPage";
import { DevicesPage } from "./pages/DevicesPage";
import { MonitoringPage } from "./pages/MonitoringPage";
import { ZabbixPage } from "./pages/ZabbixPage";
import { SecurityPage } from "./pages/SecurityPage";
import { IncidentsPage } from "./pages/IncidentsPage";
import { ReportsPage } from "./pages/ReportsPage";

export default function App() {
  return (
    <AuthProvider>
      <DataModeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              path="/"
              element={
                <ProtectedRoute>
                  <Layout />
                </ProtectedRoute>
              }
            >
              <Route index element={<DashboardPage />} />
              <Route path="topology" element={<TopologyPage />} />
              <Route path="devices" element={<DevicesPage />} />
              <Route path="monitoring" element={<MonitoringPage />} />
              <Route path="zabbix" element={<ZabbixPage />} />
              <Route path="security" element={<SecurityPage />} />
              <Route path="incidents" element={<IncidentsPage />} />
              <Route path="reports" element={<ReportsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </DataModeProvider>
    </AuthProvider>
  );
}
