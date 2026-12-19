"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import api, { apiError } from "@/lib/api";
import { flattenClients, type Client } from "@/lib/admin/clients";
import type { InboundData, ServerStatus } from "@/lib/admin/types";

interface AdminData {
  inbounds: InboundData[];
  clients: Client[];
  status: ServerStatus | null;
  loading: boolean;
  error: string | null;
  /** When the panel data last arrived, in ms. */
  loadedAt: number | null;
  refresh: () => Promise<void>;
}

const AdminDataContext = createContext<AdminData | null>(null);

const POLL_MS = 30_000;

/** Loads the panel's inbounds and server health once for every admin page, and keeps them fresh. */
export function AdminDataProvider({ children }: { children: React.ReactNode }) {
  const [inbounds, setInbounds] = useState<InboundData[]>([]);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);

  const refresh = useCallback(() => {
    if (inFlight.current) return inFlight.current;
    inFlight.current = (async () => {
      try {
        const [ib, st] = await Promise.allSettled([api.get("/admin/inbounds"), api.get("/admin/server/status")]);
        if (ib.status === "fulfilled") {
          setInbounds(ib.value.data.obj ?? []);
          setError(null);
          setLoadedAt(Date.now());
        } else {
          setError(apiError(ib.reason, "Could not load clients from the panel."));
        }
        setStatus(st.status === "fulfilled" ? st.value.data.obj ?? null : null);
      } finally {
        setLoading(false);
        inFlight.current = null;
      }
    })();
    return inFlight.current;
  }, []);

  useEffect(() => {
    void refresh();
    const onRefresh = () => void refresh();
    window.addEventListener("refresh-dashboard", onRefresh);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => {
      window.removeEventListener("refresh-dashboard", onRefresh);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const clients = useMemo(() => flattenClients(inbounds), [inbounds]);
  const value = useMemo(() => ({ inbounds, clients, status, loading, error, loadedAt, refresh }), [inbounds, clients, status, loading, error, loadedAt, refresh]);

  return <AdminDataContext.Provider value={value}>{children}</AdminDataContext.Provider>;
}

export function useAdminData(): AdminData {
  const value = useContext(AdminDataContext);
  if (!value) throw new Error("useAdminData needs an AdminDataProvider");
  return value;
}
