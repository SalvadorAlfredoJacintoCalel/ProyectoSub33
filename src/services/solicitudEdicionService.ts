import { apiClient } from "./api/client";
import type { SolicitudEdicion } from "@/types/solicitudEdicion";

const API_BASE = "/solicitudes-edicion";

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
