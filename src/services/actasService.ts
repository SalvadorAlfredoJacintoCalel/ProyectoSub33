import { apiClient } from "./api/client";

export interface Acta {
  id: number;
  correlativo: string;
  fecha: string;
  personalId?: string | null;
  nombreInvolucrado: string;
  cargoGrado?: string | null;
  tipoOrigen: string;
  asignacionTipo?: string | null;
  asignacionId?: number | null;
  unidadCodigo?: string | null;
  fechaProgramada?: string | null;
  diasAtraso: number;
  motivoTardanza?: string | null;
  tituloHecho: string;
  descripcion: string;
  resolucion?: string | null;
  creadoPor: string;
  createdAt: string;
}

export interface AsignacionIncumplida {
  asignacionTipo: "Mantenimiento" | "Servicio";
  asignacionId: number;
  vehiculoId?: number | null;
  unidadCodigo?: string | null;
  nombreResponsable?: string | null;
  personalId?: string | null;
  cargoGrado?: string | null;
  fechaProgramada: string;
  instruccion?: string | null;
  motivoTardanza?: string | null;
  diasAtraso: number;
  completada: boolean;
  tieneActa: boolean;
}

export interface ActaCreate {
  fecha?: string | null;
  personalId?: string | null;
  nombreInvolucrado: string;
  cargoGrado?: string | null;
  tipoOrigen: "Asignacion_Incumplida" | "Atraso_Asignacion" | "Manual";
  asignacionTipo?: "Mantenimiento" | "Servicio" | null;
  asignacionId?: number | null;
  unidadCodigo?: string | null;
  fechaProgramada?: string | null;
  diasAtraso?: number;
  motivoTardanza?: string | null;
  tituloHecho: string;
  descripcion: string;
  resolucion?: string | null;
}

export const listarActas = () => apiClient.get<Acta[]>("/personal/actas");

export const listarIncumplidas = () =>
  apiClient.get<AsignacionIncumplida[]>("/personal/asignaciones-incumplidas");

export const crearActa = (dto: ActaCreate) => apiClient.post<Acta>("/personal/actas", dto);

export const eliminarActa = (id: number) =>
  apiClient.delete<void>(`/personal/actas/${id}`);
