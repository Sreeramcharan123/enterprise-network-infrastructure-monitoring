import React, { createContext, useContext, useState } from "react";

const DataModeContext = createContext(null);

export function DataModeProvider({ children }) {
  const [mode, setModeState] = useState(() => {
    const saved = localStorage.getItem("noc_data_mode");
    return saved === "live" || saved === "demo" ? saved : "demo";
  });

  const setMode = (nextMode) => {
    const normalized = nextMode === "live" ? "live" : "demo";
    localStorage.setItem("noc_data_mode", normalized);
    setModeState(normalized);
  };

  return (
    <DataModeContext.Provider value={{ mode, isDemo: mode === "demo", setMode }}>
      {children}
    </DataModeContext.Provider>
  );
}

export function useDataMode() {
  const ctx = useContext(DataModeContext);
  if (!ctx) throw new Error("useDataMode must be used inside DataModeProvider");
  return ctx;
}
