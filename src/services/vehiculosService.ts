import { apiClient } from "./api/client";
import type {
  ApiEnvelope,
  AsignacionMantenimiento,
  AsignarMantenimiento,
  CatalogoItem,
  CuponCreate,
  CuponPeriodo,
  CuponPeriodoCreate,
  CuponUpdate,
  EstadoOperativo,
  PaginacionVehiculos,
  ReporteCupones,
  Vehiculo,
  VehiculoCupon,
  VehiculoCreate,
  VehiculoFiltros,
  VehiculoMantenimiento,
  VehiculoMantenimientoCreate,
  VehiculoResumen,
  VehiculoUpdate,
  AlertaMantenimiento,
} from "@/types/vehiculos";

const API_BASE = "/vehiculos";

export const vehiculosService = {
  getResumen: async (): Promise<VehiculoResumen> => {
    const res = await apiClient.get<ApiEnvelope<VehiculoResumen>>(`${API_BASE}/resumen`);
    return res.data;
  },

  getAlertasMantenimiento: async (): Promise<AlertaMantenimiento[]> => {
    return apiClient.get<AlertaMantenimiento[]>(`${API_BASE}/alertas`);
  },

  getVehiculos: async (filtros: VehiculoFiltros): Promise<PaginacionVehiculos> => {
    const params: Record<string, string | number> = {
      pagina: filtros.pagina,
      tamanio: filtros.tamanio,
    };
    if (filtros.busqueda) params.busqueda = filtros.busqueda;
    if (filtros.tipoId) params.tipoId = filtros.tipoId;
    if (filtros.estadoOperativo) params.estadoOperativo = filtros.estadoOperativo;
    if (filtros.origen) params.origen = filtros.origen;
    if (filtros.estado) params.estado = filtros.estado;

    const res = await apiClient.get<ApiEnvelope<PaginacionVehiculos>>(API_BASE, { params });
    return res.data;
  },

  getVehiculoById: async (id: number): Promise<Vehiculo> => {
    const res = await apiClient.get<ApiEnvelope<Vehiculo>>(`${API_BASE}/${id}`);
    return res.data;
  },

  createVehiculo: async (data: VehiculoCreate): Promise<Vehiculo> => {
    const res = await apiClient.post<ApiEnvelope<Vehiculo>>(API_BASE, data);
    return res.data;
  },

  updateVehiculo: async (id: number, data: VehiculoUpdate): Promise<Vehiculo> => {
    const res = await apiClient.put<ApiEnvelope<Vehiculo>>(`${API_BASE}/${id}`, data);
    return res.data;
  },

  changeEstado: async (id: number, estado: "Activo" | "Inactivo"): Promise<Vehiculo> => {
    const res = await apiClient.patch<ApiEnvelope<Vehiculo>>(`${API_BASE}/${id}/estado`, { estado });
    return res.data;
  },

  cambiarEstadoOperativo: async (id: number, estadoOperativo: EstadoOperativo): Promise<Vehiculo> => {
    const res = await apiClient.patch<ApiEnvelope<Vehiculo>>(`${API_BASE}/${id}/estado-operativo`, {
      estadoOperativo,
    });
    return res.data;
  },

  deleteVehiculo: async (id: number): Promise<void> => {
    await apiClient.delete<ApiEnvelope<unknown>>(`${API_BASE}/${id}`);
  },

  // ── Mantenimientos ────────────────────────────────────────────────────────
  getMantenimientos: async (
    vehiculoId: number,
    incluirEliminados = false,
  ): Promise<VehiculoMantenimiento[]> => {
    const res = await apiClient.get<ApiEnvelope<VehiculoMantenimiento[]>>(
      `${API_BASE}/${vehiculoId}/mantenimientos`,
      { params: incluirEliminados ? { incluirEliminados: true } : undefined },
    );
    return res.data;
  },

  asignarMantenimiento: async (data: AsignarMantenimiento): Promise<void> => {
    await apiClient.post<ApiEnvelope<unknown>>(`${API_BASE}/asignaciones-mantenimiento`, data);
  },

  getAsignaciones: async (): Promise<AsignacionMantenimiento[]> => {
    const res = await apiClient.get<ApiEnvelope<AsignacionMantenimiento[]>>(
      `${API_BASE}/asignaciones-mantenimiento`,
    );
    return res.data;
  },

  getAsignacion: async (id: number): Promise<AsignacionMantenimiento> => {
    const res = await apiClient.get<ApiEnvelope<AsignacionMantenimiento>>(
      `${API_BASE}/asignaciones-mantenimiento/${id}`,
    );
    return res.data;
  },

  aceptarAsignacion: async (id: number): Promise<void> => {
    await apiClient.post<ApiEnvelope<unknown>>(
      `${API_BASE}/asignaciones-mantenimiento/${id}/aceptar`,
      {},
    );
  },

  reenviarAsignacion: async (id: number): Promise<AsignacionMantenimiento> => {
    const res = await apiClient.post<ApiEnvelope<AsignacionMantenimiento>>(
      `${API_BASE}/asignaciones-mantenimiento/${id}/reenviar`,
      {},
    );
    return res.data;
  },

  eliminarAsignacion: async (id: number): Promise<void> => {
    await apiClient.delete<ApiEnvelope<unknown>>(
      `${API_BASE}/asignaciones-mantenimiento/${id}`,
    );
  },

  createMantenimiento: async (
    vehiculoId: number,
    data: VehiculoMantenimientoCreate,
  ): Promise<VehiculoMantenimiento> => {
    const res = await apiClient.post<ApiEnvelope<VehiculoMantenimiento>>(
      `${API_BASE}/${vehiculoId}/mantenimientos`,
      data,
    );
    return res.data;
  },

  updateMantenimiento: async (
    id: number,
    data: VehiculoMantenimientoCreate,
  ): Promise<VehiculoMantenimiento> => {
    const res = await apiClient.put<ApiEnvelope<VehiculoMantenimiento>>(
      `${API_BASE}/mantenimientos/${id}`,
      data,
    );
    return res.data;
  },

  finalizarMantenimiento: async (id: number): Promise<Vehiculo> => {
    const res = await apiClient.post<ApiEnvelope<Vehiculo>>(
      `${API_BASE}/mantenimientos/${id}/finalizar`,
      {},
    );
    return res.data;
  },

  deleteMantenimiento: async (id: number): Promise<void> => {
    await apiClient.delete<ApiEnvelope<unknown>>(`${API_BASE}/mantenimientos/${id}`);
  },

  reactivarMantenimiento: async (id: number): Promise<void> => {
    await apiClient.post<ApiEnvelope<unknown>>(`${API_BASE}/mantenimientos/${id}/reactivar`, {});
  },

  // ── Cupones ───────────────────────────────────────────────────────────────
  getPeriodo: async (anio: number, mes: number): Promise<CuponPeriodo> => {
    const res = await apiClient.get<ApiEnvelope<CuponPeriodo>>(
      `${API_BASE}/cupones/periodos/${anio}/${mes}`,
    );
    return res.data;
  },

  savePeriodo: async (data: CuponPeriodoCreate): Promise<CuponPeriodo> => {
    const res = await apiClient.put<ApiEnvelope<CuponPeriodo>>(
      `${API_BASE}/cupones/periodos`,
      data,
    );
    return res.data;
  },

  getReporteImpresion: async (anio: number, mes: number): Promise<ReporteCupones> => {
    const res = await apiClient.get<ApiEnvelope<ReporteCupones>>(
      `${API_BASE}/cupones/periodos/${anio}/${mes}/reporte`,
    );
    return res.data;
  },

  createCupon: async (data: CuponCreate): Promise<VehiculoCupon> => {
    const res = await apiClient.post<ApiEnvelope<VehiculoCupon>>(`${API_BASE}/cupones`, data);
    return res.data;
  },

  updateCupon: async (id: number, data: CuponUpdate): Promise<VehiculoCupon> => {
    const res = await apiClient.put<ApiEnvelope<VehiculoCupon>>(
      `${API_BASE}/cupones/${id}`,
      data,
    );
    return res.data;
  },

  deleteCupon: async (id: number): Promise<void> => {
    await apiClient.delete<ApiEnvelope<unknown>>(`${API_BASE}/cupones/${id}`);
  },

  desactivarCupon: async (id: number): Promise<void> => {
    await apiClient.patch<ApiEnvelope<unknown>>(`${API_BASE}/cupones/${id}/desactivar`, {});
  },

  reactivarCupon: async (id: number): Promise<void> => {
    await apiClient.patch<ApiEnvelope<unknown>>(`${API_BASE}/cupones/${id}/reactivar`, {});
  },

  purgeCupon: async (id: number): Promise<void> => {
    await apiClient.delete<ApiEnvelope<unknown>>(`${API_BASE}/cupones/${id}/purge?confirmoEliminacionPermanente=true`);
  },

  // ── Catálogos ─────────────────────────────────────────────────────────────
  getTiposVehiculo: async (): Promise<CatalogoItem[]> =>
    apiClient.get<CatalogoItem[]>("/configuracion/catalogos/tipos-vehiculo"),

  getGasolineras: async (): Promise<CatalogoItem[]> =>
    apiClient.get<CatalogoItem[]>("/configuracion/catalogos/gasolineras"),

  getTalleres: async (): Promise<CatalogoItem[]> =>
    apiClient.get<CatalogoItem[]>("/configuracion/catalogos/talleres"),
};
