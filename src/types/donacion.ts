export type TipoDonacion = "Monetaria" | "Material";
export type EstadoDonacion = "Pendiente" | "Confirmado" | "Procesado";
export type CategoriaDonacion = "Efectivo" | "Insumos Médicos" | "Equipo/Herramientas" | "Vehículos";
export type MetodoPago = "Efectivo" | "Transferencia" | "Cheque";

export interface MaterialDonacion {
  materialId?: number;
  descripcion: string;
  cantidad: number;
  valorEstimado: number;
  categoria?: string;
  codigoBarras?: string;
}

export interface Donacion {
  donacionId: number;
  fecha: string;
  noRecibo: string;
  donante: string;
  dpiNit?: string | null;
  telefono?: string | null;
  tipo: TipoDonacion;
  categoria?: string | null;
  descripcion?: string | null;
  monto: number;
  estado: EstadoDonacion;
  metodoPago?: string | null;
  noComprobante?: string | null;
  subestacion?: string | null;
  origenRecepcion?: string | null;
  eliminadoEn?: string | null;
  createdAt?: string;
  updatedAt?: string;
  materiales?: MaterialDonacion[];
}

export interface DonacionCreate {
  fecha?: string;
  noRecibo?: string;
  donante: string;
  dpiNit?: string;
  telefono?: string;
  tipo: TipoDonacion;
  categoria?: string;
  descripcion?: string;
  monto: number;
  estado?: EstadoDonacion;
  metodoPago?: string;
  noComprobante?: string;
  subestacion?: string;
  origenRecepcion?: string;
  materiales?: MaterialDonacion[];
}

export interface DonacionUpdate {
  fecha?: string;
  noRecibo?: string;
  donante: string;
  dpiNit?: string;
  telefono?: string;
  tipo: TipoDonacion;
  categoria?: string;
  descripcion?: string;
  monto: number;
  estado?: EstadoDonacion;
  metodoPago?: string;
  noComprobante?: string;
  subestacion?: string;
  origenRecepcion?: string;
  materiales?: MaterialDonacion[];
}

export interface DonacionFiltros {
  busqueda?: string;
  tipo?: string;
  categoria?: string;
  estado?: string;
  origen?: string;
  desde?: string;
  hasta?: string;
  incluirEliminados?: boolean;
  pagina: number;
  tamanio: number;
}

export interface DonacionListResponse {
  items: Donacion[];
  totalItems: number;
  paginaActual: number;
  tamanoPagina: number;
  totalPaginas: number;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

export interface DonacionMovimiento {
  movimientoId: number;
  libroId: number;
  fecha: string;
  descripcion: string;
  firmado: boolean;
  tipoDocumentoId?: number | null;
  tipoDocumentoNombre?: string | null;
  noDocumento?: string | null;
  entrada: number;
  salida: number;
  saldo: number;
  donacionId?: number | null;
  vehiculoId?: number | null;
  createdAt?: string | null;
}

export interface DonacionLibro {
  libroId: number;
  anio: number;
  mes: number;
  saldoInicial: number;
  saldoFinal: number;
  notas?: string | null;
  totalEntradas: number;
  totalSalidas: number;
  movimientos: DonacionMovimiento[];
}

export interface DonacionMovimientoCreate {
  anio: number;
  mes: number;
  descripcion: string;
  fecha: string;
  firmado: boolean;
  tipoDocumentoId?: number | null;
  noDocumento?: string | null;
  entrada: number;
  salida: number;
}

export type DonacionMovimientoUpdate = Omit<DonacionMovimientoCreate, "anio" | "mes">;
