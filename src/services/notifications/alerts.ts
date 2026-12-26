import { listDraftsForUser } from "@/services/drafts/draftRegistry";
import { vehiculosService } from "@/services/vehiculosService";
import { notificacionesService } from "@/services/notificacionesService";
import { apiClient } from "@/services/api/client";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";

export type AlertKind =
  | "draft"
  | "stock-agotado"
  | "stock-bajo"
  | "vehiculo-mantenimiento"
  | "vehiculo-fuera-servicio"
  | "vehiculo-servicio-proximo"
  | "mantenimiento-asignado"
  | "mantenimiento-aceptado"
  | "solicitud-edicion"
  | "notificacion";

export interface AlertItem {
  id: string;
  kind: AlertKind;
  scope: "user" | "global";
  signature: string;
  dot: string;
  title: string;
  body: string;
  time: string;
  nav: string;
  module?: string;
  key?: string;
}

export interface PendingEditRequest {
  solicitudId: number;
  modulo: string;
  entidadId: number;
  solicitanteNombre?: string | null;
  motivo: string;
  estado: string;
  createdAt: string;
}

const MODULO_LABEL: Record<string, string> = {
  emergencias: "Emergencias",
  vehiculos: "Vehículos",
  inventario: "Inventario",
  finanzas: "Finanzas",
  donaciones: "Adquisiciones",
  personal: "Personal",
  cupones: "Cupones",
};

function referenciaSolicitud(s: PendingEditRequest): string {
  const motivo = (s.motivo ?? "").trim();
  if (motivo.startsWith("[")) {
    const fin = motivo.indexOf("]");
    if (fin > 1) return motivo.slice(1, fin).trim();
  }
  return `#${s.entidadId}`;
}

export async function fetchPendingEditRequests(esAdmin = false): Promise<PendingEditRequest[]> {
  if (!esAdmin) return [];
  try {
    const respuesta = await apiClient.get<PendingEditRequest[]>("/solicitudes-edicion/pendientes");
    return Array.isArray(respuesta) ? respuesta : [];
  } catch {
    return [];
  }
}

const NAV_FOR_MODULE: Record<string, string> = {
  emergencias: "emergencias",
  personal: "personal",
  donaciones: "donaciones",
  "libro-donaciones": "donaciones",
  inventario: "inventario",
  vehiculos: "vehiculos",
  cupones: "vehiculos",
  finanzas: "finanzas",
};

function claveEdicion(modulo: string | null | undefined, entidadId: number | null | undefined): string | undefined {
  if (entidadId == null) return undefined;
  switch ((modulo ?? "").trim().toLowerCase()) {
    case "emergencias":
      return `emergencia.edit.${entidadId}`;
    case "vehiculos":
      return `vehiculo.edit.${entidadId}`;
    case "cupones":
      return `cupon.edit.${entidadId}`;
    case "donaciones":
      return `donacion.edit.${entidadId}`;
    case "personal":
      return `personal.edit.${entidadId}`;
    case "finanzas":
      return `finanzas.edit.${entidadId}`;
    case "inventario":
      return `inventario.edit.${entidadId}`;
    default:
      return undefined;
  }
}

const DISMISSED_PREFIX = "sub33.notif.dismissed.";
const LASTSEEN_PREFIX = "sub33.notif.lastseen.";
const COOLDOWN_PREFIX = "sub33.notif.cooldown.";
const AVISOS_WINDOW_PREFIX = "sub33.avisos.ventana.";

export type VentanaAvisosPeriodo = "AM" | "PM";

export interface VentanaAvisosActual {
  clave: string;
  fecha: string;
  periodo: VentanaAvisosPeriodo;
  etiqueta: string;
}

export const NOTIFY_COOLDOWN_MS = 8 * 60 * 60 * 1000;

function hasStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function scopeKey(prefix: string, username?: string | null): string {
  return prefix + (username && username.trim() ? username.trim() : "anon");
}

function readMap(prefix: string, username?: string | null): Record<string, string> {
  if (!hasStorage()) return {};
  try {
    const raw = localStorage.getItem(scopeKey(prefix, username));
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeMap(prefix: string, username: string | null | undefined, map: Record<string, string>): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(scopeKey(prefix, username), JSON.stringify(map));
  } catch {
    /* noop */
  }
}

export function isDismissed(username: string | null | undefined, id: string, signature: string): boolean {
  return readMap(DISMISSED_PREFIX, username)[id] === signature;
}

export function dismissAlert(username: string | null | undefined, id: string, signature: string): void {
  const map = readMap(DISMISSED_PREFIX, username);
  map[id] = signature;
  writeMap(DISMISSED_PREFIX, username, map);
}

export function dismissAll(username: string | null | undefined, alerts: AlertItem[]): void {
  const map = readMap(DISMISSED_PREFIX, username);
  for (const a of alerts) map[a.id] = a.signature;
  writeMap(DISMISSED_PREFIX, username, map);
}

export function getNovelties(username: string | null | undefined, alerts: AlertItem[]): AlertItem[] {
  const lastseen = readMap(LASTSEEN_PREFIX, username);
  return alerts.filter((a) => a.scope === "global" && lastseen[a.id] !== a.signature);
}

export function markSeen(username: string | null | undefined, alerts: AlertItem[]): void {
  const lastseen = readMap(LASTSEEN_PREFIX, username);
  for (const a of alerts) {
    if (a.scope === "global") lastseen[a.id] = a.signature;
  }
  writeMap(LASTSEEN_PREFIX, username, lastseen);
}

export function shouldNotify(username: string | null | undefined, now = Date.now()): boolean {
  if (!hasStorage()) return false;
  const last = Number(localStorage.getItem(scopeKey(COOLDOWN_PREFIX, username)) || 0);
  return now - last > NOTIFY_COOLDOWN_MS;
}

export function markNotified(username: string | null | undefined, now = Date.now()): void {
  if (!hasStorage()) return;
  try {
    localStorage.setItem(scopeKey(COOLDOWN_PREFIX, username), String(now));
  } catch {
    /* noop */
  }
}

const avisosVentanaMemoria = new Map<string, string>();

function horaGuatemala(now: Date): number {
  try {
    const hora = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Guatemala",
      hour: "2-digit",
      hour12: false,
    }).format(now);
    return Number(hora) % 24;
  } catch {
    return now.getHours();
  }
}

/** Ventana diaria de avisos según la hora de Guatemala (AM: 00:00–11:59, PM: 12:00–23:59). */
export function getVentanaAvisosActual(now: Date = new Date()): VentanaAvisosActual {
  const fecha = guatemalaTodayISO(now);
  const periodo: VentanaAvisosPeriodo = horaGuatemala(now) < 12 ? "AM" : "PM";
  return {
    clave: `${fecha}:${periodo}`,
    fecha,
    periodo,
    etiqueta: periodo === "AM" ? "Mañana" : "Tarde",
  };
}

function leerVentanaAvisos(username: string | null | undefined): string {
  const key = scopeKey(AVISOS_WINDOW_PREFIX, username);
  if (!hasStorage()) return avisosVentanaMemoria.get(key) ?? "";
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return avisosVentanaMemoria.get(key) ?? "";
  }
}

export function avisosYaMostradosEnVentana(
  username: string | null | undefined,
  now: Date = new Date()
): boolean {
  return leerVentanaAvisos(username) === getVentanaAvisosActual(now).clave;
}

export function marcarVentanaAvisosMostrada(
  username: string | null | undefined,
  now: Date = new Date()
): void {
  const key = scopeKey(AVISOS_WINDOW_PREFIX, username);
  const valor = getVentanaAvisosActual(now).clave;
  avisosVentanaMemoria.set(key, valor);
  if (!hasStorage()) return;
  try {
    localStorage.setItem(key, valor);
  } catch {
    /* noop */
  }
}

const KIND_LABEL: Record<AlertKind, string> = {
  draft: "borradores",
  "stock-agotado": "ítems agotados",
  "stock-bajo": "ítems con stock bajo",
  "vehiculo-mantenimiento": "vehículos en mantenimiento",
  "vehiculo-fuera-servicio": "vehículos fuera de servicio",
  "vehiculo-servicio-proximo": "servicios próximos o vencidos",
  "mantenimiento-asignado": "servicios asignados",
  "mantenimiento-aceptado": "tareas aceptadas",
  "solicitud-edicion": "solicitudes de edición",
  notificacion: "notificaciones",
};

export function summarizeNovelties(novelties: AlertItem[]): string {
  if (novelties.length === 0) return "";
  const counts = new Map<AlertKind, number>();
  for (const n of novelties) counts.set(n.kind, (counts.get(n.kind) ?? 0) + 1);
  const parts = Array.from(counts.entries()).map(([k, c]) => `${c} ${KIND_LABEL[k]}`);
  return parts.length ? `Novedades: ${parts.join(", ")}` : "";
}

function fmtTime(n: number): string {
  try {
    return new Date(n).toLocaleString("es-GT");
  } catch {
    return "";
  }
}

function vehiculoLabel(v: { noUnidad?: string | null; codigo?: string | null; marca: string; modelo: string }): string {
  if (v.noUnidad) return `Unidad ${v.noUnidad}`;
  if (v.codigo) return `#${v.codigo}`;
  return `${v.marca} ${v.modelo}`;
}

function navForNotif(tipo: string): { nav: string; module?: string } {
  const t = (tipo || "").toLowerCase();
  if (t.includes("solicitud")) return { nav: "seguridad" };
  if (t.includes("emergencia") || t.includes("servicio_asignado") || t.includes("servicio-asignado")) {
    return { nav: "emergencias", module: "emergencias" };
  }
  if (t.includes("inventario") || t.includes("insumo") || t.includes("stock")) {
    return { nav: "inventario", module: "inventario" };
  }
  if (t.includes("donacion")) return { nav: "donaciones", module: "donaciones" };
  if (t.includes("finanza") || t.includes("ingreso") || t.includes("gasto")) return { nav: "finanzas" };
  if (t.includes("personal")) return { nav: "personal", module: "personal" };
  return { nav: "vehiculos", module: "vehiculos" };
}

export async function fetchAlerts(username?: string | null, esAdmin = false): Promise<AlertItem[]> {
  const alerts: AlertItem[] = [];

  if (esAdmin) {
    const pendientes = await fetchPendingEditRequests(esAdmin);
    for (const solicitud of pendientes) {
      const modulo = MODULO_LABEL[solicitud.modulo] ?? solicitud.modulo;
      alerts.push({
        id: `solicitud-edicion:${solicitud.solicitudId}`,
        kind: "solicitud-edicion",
        scope: "user",
        signature: `pendiente:${solicitud.solicitudId}`,
        dot: "var(--warning-700)",
        title: "Solicitud de edición pendiente",
        body: `${solicitud.solicitanteNombre ?? "Usuario"} · ${modulo} · ${referenciaSolicitud(solicitud)}`,
        time: fmtTime(new Date(solicitud.createdAt).getTime()),
        nav: "solicitudes",
        module: solicitud.modulo,
      });
    }
  }

  const drafts = listDraftsForUser(username ?? null);
  for (const d of drafts) {
    alerts.push({
      id: `draft:${d.key}`,
      kind: "draft",
      scope: "user",
      signature: "pending",
      dot: "var(--red)",
      title: d.label || "Borrador guardado",
      body: "Borrador sin enviar",
      time: fmtTime(d.updatedAt),
      nav: NAV_FOR_MODULE[d.module] ?? d.module,
      module: d.module,
      key: d.key,
    });
  }

  try {
    const list = await vehiculosService.getVehiculos({ pagina: 1, tamanio: 500 });
    for (const v of list.items) {
      if (v.estadoOperativo === "Mantenimiento") {
        alerts.push({
          id: `vehiculo-mantenimiento:${v.vehiculoId}`,
          kind: "vehiculo-mantenimiento",
          scope: "global",
          signature: v.estadoOperativo,
          dot: "var(--brand-600)",
          title: vehiculoLabel(v),
          body: "Vehículo en mantenimiento",
          time: "",
          nav: "vehiculos",
        });
      } else if (v.estadoOperativo === "Fuera de Servicio") {
        alerts.push({
          id: `vehiculo-fuera-servicio:${v.vehiculoId}`,
          kind: "vehiculo-fuera-servicio",
          scope: "global",
          signature: v.estadoOperativo,
          dot: "var(--text-3)",
          title: vehiculoLabel(v),
          body: "Vehículo fuera de servicio",
          time: "",
          nav: "vehiculos",
        });
      }
    }
  } catch {
    /* vehicles offline */
  }

  try {
    const resumen = await notificacionesService.getNotificaciones();
    for (const n of resumen.items ?? []) {
      if (n.leida) continue;

      const tipoNotificacion = (n.tipo ?? "").toLowerCase();
      if (tipoNotificacion === "solicitud_edicion" || tipoNotificacion === "solicitud-edicion") {
        continue;
      }

      if (
        tipoNotificacion.includes("solicitud-edicion-aprobada")
        || tipoNotificacion.includes("solicitud_edicion_aprobada")
        || tipoNotificacion.includes("solicitud-edicion-rechazada")
        || tipoNotificacion.includes("solicitud_edicion_rechazada")
      ) {
        const aprobada = tipoNotificacion.includes("aprobada");
        const modulo = (n.modulo ?? "").trim().toLowerCase();
        const key = aprobada ? claveEdicion(modulo, n.entidadId) : undefined;
        alerts.push({
          id: `notif:${n.notificacionId}`,
          kind: "notificacion",
          scope: "user",
          signature: String(n.notificacionId),
          dot: aprobada ? "var(--success-600)" : "var(--red)",
          title: n.titulo,
          body: n.mensaje,
          time: fmtTime(new Date(n.createdAt).getTime()),
          nav: NAV_FOR_MODULE[modulo] ?? navForNotif(n.tipo).nav,
          module: modulo === "cupones" ? "vehiculos" : modulo,
          key,
        });
        continue;
      }

      if (n.tipo === "mantenimiento_asignado") {
        alerts.push({
          id: `notif:${n.notificacionId}`,
          kind: "mantenimiento-asignado",
          scope: "user",
          signature: String(n.notificacionId),
          dot: "var(--brand-600)",
          title: n.titulo,
          body: n.mensaje,
          time: fmtTime(new Date(n.createdAt).getTime()),
          nav: "vehiculos",
          module: "vehiculos",
          key: n.entidadId != null ? `asignacion.${n.entidadId}` : undefined,
        });
        continue;
      }

      if (n.tipo === "mantenimiento_aceptado") {
        alerts.push({
          id: `notif:${n.notificacionId}`,
          kind: "mantenimiento-aceptado",
          scope: "user",
          signature: String(n.notificacionId),
          dot: "var(--success-600)",
          title: n.titulo,
          body: n.mensaje,
          time: fmtTime(new Date(n.createdAt).getTime()),
          nav: "vehiculos",
          module: "vehiculos",
          key: "asignaciones",
        });
        continue;
      }

      if (n.tipo === "km" || n.tipo === "fecha_proxima" || n.tipo === "fecha_vencida") {
        alerts.push({
          id: `notif:${n.notificacionId}`,
          kind: "vehiculo-servicio-proximo",
          scope: "user",
          signature: String(n.notificacionId),
          dot: n.tipo === "fecha_vencida" ? "var(--red)" : "var(--warning-700)",
          title: n.titulo,
          body: n.mensaje,
          time: fmtTime(new Date(n.createdAt).getTime()),
          nav: "vehiculos",
        });
        continue;
      }

      // Fallback: cualquier otra notificación no leída también aparece en la
      // campana hasta que sea confirmada o atendida.
      const destino = navForNotif(n.tipo);
      alerts.push({
        id: `notif:${n.notificacionId}`,
        kind: "notificacion",
        scope: "user",
        signature: String(n.notificacionId),
        dot: "var(--brand-600)",
        title: n.titulo,
        body: n.mensaje,
        time: fmtTime(new Date(n.createdAt).getTime()),
        nav: destino.nav,
        module: destino.module,
      });
    }
  } catch {
    /* notifications offline */
  }

  return alerts;
}

