export interface Notificacion {
  notificacionId: number;
  tipo: string;
  titulo: string;
  mensaje: string;
  modulo?: string | null;
  entidadId?: number | null;
  leida: boolean;
  createdAt: string;
}

export interface NotificacionesResumen {
  items: Notificacion[];
  noLeidas: number;
}
