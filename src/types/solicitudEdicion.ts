export interface SolicitudEdicion {
  solicitudId: number;
  modulo: string;
  entidadId: number;
  solicitanteId?: string | null;
  solicitanteNombre?: string | null;
  motivo: string;
  estado: "Pendiente" | "Aprobada" | "Rechazada" | "Usada";
  aprobadaPorId?: string | null;
  aprobadaEn?: string | null;
  expiraEn?: string | null;
  createdAt: string;
}

export interface CrearSolicitudEdicion {
  modulo: string;
  entidadId: number;
  motivo: string;
  solicitanteNombre?: string | null;
}
