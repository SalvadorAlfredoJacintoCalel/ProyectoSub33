import { apiClient } from "./api/client";
import type { NotificacionesResumen } from "@/types/notificaciones";

const API_BASE = "/notificaciones";

export const notificacionesService = {
  getNotificaciones: async (): Promise<NotificacionesResumen> =>
    apiClient.get<NotificacionesResumen>(API_BASE),

  marcarLeida: async (id: number): Promise<void> => {
    await apiClient.patch<unknown>(`${API_BASE}/${id}/leida`, {});
  },

  marcarTodasLeidas: async (): Promise<void> => {
    await apiClient.patch<unknown>(`${API_BASE}/leidas`, {});
  },
};
