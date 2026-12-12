import { useCallback, useEffect, useState } from "react";
import { apiClient } from "./api/client";
import { subscribeDataChanged } from "@/services/refresh/dataRefresh";
import type { SolicitudEdicion } from "@/types/solicitudEdicion";

const API_BASE = "/solicitudes-edicion";

export type EstadoSolicitudActiva = "Pendiente" | "Aprobada" | null;

export function estadoSolicitudActiva(
  solicitudes: SolicitudEdicion[],
  modulo: string,
  entidadId: number,
): EstadoSolicitudActiva {
  const ahora = Date.now();
  const vigentes = solicitudes.filter((s) => {
    if (s.modulo !== modulo || s.entidadId !== entidadId) return false;
    if (s.estado === "Pendiente") return true;
    if (s.estado !== "Aprobada") return false;
    return !s.expiraEn || new Date(s.expiraEn).getTime() > ahora;
  });

  if (vigentes.some((s) => s.estado === "Aprobada")) return "Aprobada";
  if (vigentes.some((s) => s.estado === "Pendiente")) return "Pendiente";
  return null;
}

export function useSolicitudesEdicion() {
  const [solicitudes, setSolicitudes] = useState<SolicitudEdicion[]>([]);

  const recargar = useCallback(async () => {
    try {
      const data = await solicitudEdicionService.misSolicitudes();
      setSolicitudes(Array.isArray(data) ? data : []);
    } catch {
      setSolicitudes([]);
    }
  }, []);

  useEffect(() => {
    void recargar();
    return subscribeDataChanged((modulos) => {
      if (modulos.includes("solicitudes")) void recargar();
    });
  }, [recargar]);

  return { solicitudes, recargar };
}

export const solicitudEdicionService = {
  crear: async (data: { modulo: string; entidadId: number; motivo: string; solicitanteNombre?: string | null }): Promise<SolicitudEdicion> =>
    apiClient.post<SolicitudEdicion>(API_BASE, data),

  misSolicitudes: async (): Promise<SolicitudEdicion[]> =>
    apiClient.get<SolicitudEdicion[]>(`${API_BASE}/mias`),

  pendientes: async (): Promise<SolicitudEdicion[]> =>
    apiClient.get<SolicitudEdicion[]>(`${API_BASE}/pendientes`),

  aprobar: async (id: number): Promise<SolicitudEdicion> =>
    apiClient.post<SolicitudEdicion>(`${API_BASE}/${id}/aprobar`, {}),

  consumir: async (modulo: string, entidadId: number): Promise<{ exito: boolean }> =>
    apiClient.post<{ exito: boolean }>(`${API_BASE}/consumir`, { modulo, entidadId }),
};
