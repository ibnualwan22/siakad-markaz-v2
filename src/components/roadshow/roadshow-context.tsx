"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type RoadshowEventSummary = {
  id: string;
  nama: string;
  lembagaMitra: string;
  kota: string | null;
  tanggalMulai: string | null;
  tanggalSelesai: string | null;
  jumlahUsbu: number;
  status: string;
  _count?: {
    programs: number;
    kelasList: number;
    santriList: number;
    sesiList: number;
    pengajarList: number;
    absenSesiList: number;
  };
};

type RoadshowContextValue = {
  events: RoadshowEventSummary[];
  activeEventId: string;
  activeEvent: RoadshowEventSummary | null;
  setActiveEventId: (id: string) => void;
  refreshEvents: () => Promise<void>;
  loadingEvents: boolean;
  permissions: string[];
  canEdit: boolean;
  canAbsensi: boolean;
  canNilai: boolean;
  canSyahadah: boolean;
};

const RoadshowContext = createContext<RoadshowContextValue | null>(null);
const STORAGE_KEY = "roadshow_active_event_id_v1";

function hasPerm(perms: string[], ...needed: string[]) {
  if (perms.includes("*")) return true;
  return needed.some((p) => perms.includes(p));
}

export function RoadshowProvider({
  children,
  permissions,
}: {
  children: React.ReactNode;
  permissions: string[];
}) {
  const [events, setEvents] = useState<RoadshowEventSummary[]>([]);
  const [activeEventId, setActiveEventIdState] = useState<string>("");
  const [loadingEvents, setLoadingEvents] = useState<boolean>(true);

  const setActiveEventId = useCallback((id: string) => {
    setActiveEventIdState(id);
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshEvents = useCallback(async () => {
    setLoadingEvents(true);
    try {
      const res = await fetch("/api/roadshow/events");
      if (!res.ok) return;
      const data = await res.json();
      const list: RoadshowEventSummary[] = data.events ?? [];
      setEvents(list);

      setActiveEventIdState((current) => {
        if (current && list.some((e) => e.id === current)) return current;
        let stored = "";
        try {
          stored = localStorage.getItem(STORAGE_KEY) || "";
        } catch {
          /* ignore */
        }
        if (stored && list.some((e) => e.id === stored)) return stored;
        const active = list.find((e) => e.status === "AKTIF") ?? list[0];
        const nextId = active?.id ?? "";
        if (nextId) {
          try {
            localStorage.setItem(STORAGE_KEY, nextId);
          } catch {
            /* ignore */
          }
        }
        return nextId;
      });
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    void refreshEvents();
  }, [refreshEvents]);

  const activeEvent = events.find((e) => e.id === activeEventId) ?? null;

  return (
    <RoadshowContext.Provider
      value={{
        events,
        activeEventId,
        activeEvent,
        setActiveEventId,
        refreshEvents,
        loadingEvents,
        permissions,
        canEdit: hasPerm(permissions, "roadshow_edit"),
        canAbsensi: hasPerm(permissions, "roadshow_edit", "roadshow_absensi"),
        canNilai: hasPerm(permissions, "roadshow_edit", "roadshow_nilai"),
        canSyahadah: hasPerm(permissions, "roadshow_edit", "roadshow_syahadah"),
      }}
    >
      {children}
    </RoadshowContext.Provider>
  );
}

export function useRoadshow() {
  const ctx = useContext(RoadshowContext);
  if (!ctx) {
    throw new Error("useRoadshow must be used inside RoadshowProvider");
  }
  return ctx;
}
