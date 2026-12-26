import { apiClient } from "./api/client";
import type { NotificacionesResumen } from "@/types/notificaciones";

const API_BASE = "/notificaciones";

const leidasEnProceso = new Map<number, Promise<unknown>>();

export const notificacionesService = {
  getNotificaciones: async (): Promise<NotificacionesResumen> =>
    apiClient.get<NotificacionesResumen>(API_BASE),

  marcarLeida: async (id: number): Promise<void> => {
    const enCurso = leidasEnProceso.get(id);
    if (enCurso) {
      await enCurso;
      return;
    }
    const peticion = apiClient
      .patch<unknown>(`${API_BASE}/${id}/leida`, {})
      .finally(() => leidasEnProceso.delete(id));
    leidasEnProceso.set(id, peticion);
    await peticion;
  },

  marcarTodasLeidas: async (): Promise<void> => {
    await apiClient.patch<unknown>(`${API_BASE}/leidas`, {});
  },
};
