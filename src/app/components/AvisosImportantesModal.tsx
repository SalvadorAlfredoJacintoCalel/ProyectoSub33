import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCircle2, ClipboardList, FileText, ShieldAlert, Truck } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { useAuth } from "@/context/AuthContext";
import { clearDraftKey, emitDraftsChanged, listDraftsForUser } from "@/services/drafts/draftRegistry";
import { notificacionesService } from "@/services/notificacionesService";
import { vehiculosService } from "@/services/vehiculosService";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import {
  avisosYaMostradosEnVentana,
  dismissAlert,
  getVentanaAvisosActual,
  isDismissed,
  marcarVentanaAvisosMostrada,
} from "@/services/notifications/alerts";

type AvisoIcon = "draft" | "tarea" | "mantenimiento" | "baja" | "solicitud" | "notificacion";

interface AvisoItem {
  id: string;
  titulo: string;
  detalle: string;
  nav?: string;
  module?: string;
  key?: string;
  notificacionId?: number;
  signature?: string;
  icon: AvisoIcon;
  prioridad: number;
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
  seguridad: "seguridad",
  solicitudes: "seguridad",
};

const MODULO_LABEL: Record<string, string> = {
  emergencias: "Emergencias",
  personal: "Personal",
  donaciones: "Adquisiciones",
  "libro-donaciones": "Adquisiciones",
  inventario: "Inventario",
  vehiculos: "Vehículos",
  cupones: "Vehículos",
  finanzas: "Finanzas",
  seguridad: "Seguridad",
  solicitudes: "Seguridad",
  reportes: "Reportes",
  general: "General",
};

function normalizarModulo(modulo?: string | null): string {
  const m = (modulo ?? "").trim().toLowerCase();
  if (!m) return "general";
  if (m === "libro-donaciones") return "donaciones";
  if (m === "cupones") return "vehiculos";
  if (m === "solicitudes") return "seguridad";
  return m;
}

function moduloLabel(modulo: string): string {
  return MODULO_LABEL[modulo] ?? (modulo === "general" ? "General" : modulo.charAt(0).toUpperCase() + modulo.slice(1));
}

function navDeModulo(modulo: string): string {
  return NAV_FOR_MODULE[modulo] ?? (modulo === "general" ? "bienvenida" : modulo);
}

function moduloDeNotificacion(tipo: string, modulo?: string | null): string {
  const m = normalizarModulo(modulo);
  if (m !== "general") return m;
  const t = tipo.toLowerCase();
  if (t.includes("solicitud")) return "seguridad";
  if (t.includes("emergencia") || t.includes("servicio_asignado") || t.includes("servicio-asignado")) return "emergencias";
  if (t.includes("inventario") || t.includes("insumo") || t.includes("stock")) return "inventario";
  if (t.includes("donacion")) return "donaciones";
  if (t.includes("finanza") || t.includes("ingreso") || t.includes("gasto")) return "finanzas";
  if (t.includes("personal")) return "personal";
  if (t.includes("vehiculo") || t.includes("mantenimiento") || t === "km" || t.includes("fecha_")) return "vehiculos";
  return "general";
}

function prioridadNotificacion(tipo: string): number {
  const t = tipo.toLowerCase();
  if (t.includes("vencida") || t.includes("fuera_servicio") || t.includes("fuera-servicio") || t.includes("critic") || t.includes("urgente")) {
    return 100;
  }
  if (t.includes("rechaz")) return 95;
  if (t.includes("agotado") || t.includes("stock_bajo") || t.includes("stock-bajo")) return 90;
  if (t.includes("aprobada")) return 65;
  if (
    t === "mantenimiento_asignado"
    || t.includes("servicio_asignado")
    || t.includes("servicio-asignado")
    || t === "solicitud_edicion"
    || t === "solicitud-edicion"
  ) {
    return 90;
  }
  if (t === "km" || t.includes("proxima") || t.includes("mantenimiento_aceptado")) return 75;
  return 60;
}

function iconoNotificacion(tipo: string): AvisoIcon {
  const t = tipo.toLowerCase();
  if (
    t === "mantenimiento_asignado"
    || t === "mantenimiento_aceptado"
    || t.includes("servicio_asignado")
    || t.includes("servicio-asignado")
  ) {
    return "tarea";
  }
  if (t.includes("solicitud")) return "solicitud";
  if (t === "km" || t.includes("fecha_") || t.includes("mantenimiento")) return "mantenimiento";
  return "notificacion";
}

function claveEdicionNotif(modulo: string | null | undefined, entidadId: number | null | undefined): string | undefined {
  if (entidadId == null) return undefined;
  switch ((modulo ?? "").trim().toLowerCase()) {
    case "emergencias":
      return `emergencia.edit.${entidadId}`;
    case "vehiculos":
      return `vehiculo.edit.${entidadId}`;
    case "cupones":
      return `cupon.edit.${entidadId}`;
    case "donaciones":
    case "libro-donaciones":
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

export function AvisosImportantesModal({
  onNavigate,
}: {
  onNavigate: (nav: string, module?: string, key?: string) => void;
}) {
  const { user, role, authLoading, token } = useAuth();
  const isAdmin = role === "admin";
  const [open, setOpen] = useState(false);
  const [cards, setCards] = useState<AvisoItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [ventanaClave, setVentanaClave] = useState(() => getVentanaAvisosActual().clave);
  const processedKeyRef = useRef("");

  useEffect(() => {
    const timer = window.setInterval(() => {
      const actual = getVentanaAvisosActual().clave;
      setVentanaClave((prev) => (prev === actual ? prev : actual));
    }, 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (authLoading || !token || !user) {
      if (!authLoading && (!token || !user)) {
        setOpen(false);
        setCards([]);
        processedKeyRef.current = "";
      }
      return;
    }

    const username = user.username ?? null;
    const marca = `${username ?? "anon"}|${ventanaClave}`;
    if (processedKeyRef.current === marca) return;
    processedKeyRef.current = marca;
    const ahora = new Date();
    if (avisosYaMostradosEnVentana(username, ahora)) return;

    let cancelled = false;
    setLoading(true);
    const drafts = listDraftsForUser(username);

    Promise.allSettled([
      notificacionesService.getNotificaciones(),
      isAdmin
        ? vehiculosService.getVehiculos({ pagina: 1, tamanio: 500, estado: "Inactivo" })
        : Promise.resolve({ items: [] as unknown[] }),
      isAdmin ? solicitudEdicionService.pendientes() : Promise.resolve([]),
    ])
      .then(([notifsRes, bajasRes, solicitudesRes]) => {
        if (cancelled) return;
        const avisos: AvisoItem[] = [];

        for (const d of drafts) {
          const modulo = normalizarModulo(d.module);
          if (isDismissed(username, `draft:${d.key}`, "pending")) continue;
          avisos.push({
            id: `draft:${d.key}`,
            titulo: d.label || "Borrador sin enviar",
            detalle: "Tienes un borrador guardado que aún no se envía.",
            nav: NAV_FOR_MODULE[d.module] ?? navDeModulo(modulo),
            module: modulo,
            key: d.key,
            signature: "pending",
            icon: "draft",
            prioridad: 30,
          });
        }

        const notifs =
          notifsRes.status === "fulfilled" ? (notifsRes.value.items ?? []) : [];

        for (const n of notifs) {
          if (n.leida) continue;
          const tipo = (n.tipo ?? "").toLowerCase();
          if (tipo === "solicitud_edicion" || tipo === "solicitud-edicion") continue;
          const firma = String(n.notificacionId);
          if (isDismissed(username, `notif:${n.notificacionId}`, firma)) continue;

          const modulo = moduloDeNotificacion(tipo, n.modulo);
          const esAsignado = tipo === "mantenimiento_asignado";
          const esAceptado = tipo === "mantenimiento_aceptado";
          const esRespuestaSolicitud =
            tipo.includes("solicitud-edicion-aprobada")
            || tipo.includes("solicitud_edicion_aprobada")
            || tipo.includes("solicitud-edicion-rechazada")
            || tipo.includes("solicitud_edicion_rechazada");
          const key = esAsignado && n.entidadId != null
            ? `asignacion.${n.entidadId}`
            : esAceptado
              ? "asignaciones"
              : esRespuestaSolicitud
                ? claveEdicionNotif(n.modulo, n.entidadId)
                : undefined;

          avisos.push({
            id: `notif:${n.notificacionId}`,
            titulo: n.titulo,
            detalle: n.mensaje,
            nav: navDeModulo(modulo),
            module: modulo,
            key,
            notificacionId: n.notificacionId,
            signature: firma,
            icon: iconoNotificacion(tipo),
            prioridad: prioridadNotificacion(tipo),
          });
        }

        if (bajasRes.status === "fulfilled") {
          const bajas = (bajasRes.value as { items?: unknown[] })?.items ?? [];
          if (bajas.length > 0) {
            avisos.push({
              id: "unidades-inactivas",
              titulo: "Unidades dadas de baja",
              detalle: `${bajas.length} unidad(es) inactiva(s) o dada(s) de baja en la flota.`,
              nav: "vehiculos",
              module: "vehiculos",
              icon: "baja",
              prioridad: 45,
            });
          }
        }

        if (solicitudesRes.status === "fulfilled") {
          const solicitudes = solicitudesRes.value as { estado?: string }[];
          const pendientes = solicitudes.filter((s) => s.estado === "Pendiente").length;
          if (pendientes > 0) {
            avisos.push({
              id: "solicitudes-edicion",
              titulo: "Solicitudes de edición pendientes",
              detalle: `${pendientes} solicitud(es) de edición esperando tu revisión.`,
              nav: "seguridad",
              module: "seguridad",
              icon: "solicitud",
              prioridad: 90,
            });
          }
        }

        if (avisos.length > 0) {
          setCards(avisos);
          setOpen(true);
          marcarVentanaAvisosMostrada(username, ahora);
        } else {
          setCards([]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, authLoading, token, ventanaClave]);

  const cardsOrdenadas = useMemo(
    () => [...cards].sort((a, b) => b.prioridad - a.prioridad),
    [cards]
  );

  const grupos = useMemo(() => {
    const map = new Map<string, { modulo: string; items: AvisoItem[]; prioridad: number }>();
    for (const aviso of cardsOrdenadas) {
      const modulo = aviso.module ?? "general";
      const existente = map.get(modulo);
      if (existente) {
        existente.items.push(aviso);
        existente.prioridad = Math.max(existente.prioridad, aviso.prioridad);
      } else {
        map.set(modulo, { modulo, items: [aviso], prioridad: aviso.prioridad });
      }
    }
    return Array.from(map.values())
      .map((g) => ({
        ...g,
        label: moduloLabel(g.modulo),
        items: [...g.items].sort((a, b) => b.prioridad - a.prioridad),
      }))
      .sort((a, b) => b.prioridad - a.prioridad || a.label.localeCompare(b.label, "es"));
  }, [cardsOrdenadas]);

  const totalPendientes = cardsOrdenadas.length;
  const ventanaLabel = ventanaClave.endsWith(":AM") ? "Mañana (AM)" : "Tarde (PM)";

  function marcarMostrado() {
    // Cierra el modal solo para esta ventana visual. No marca notificaciones
    // como leídas: la lectura se actualiza al confirmar o revisar cada aviso.
    setOpen(false);
  }

  function quitarTarjeta(id: string) {
    setCards((prev) => {
      const siguiente = prev.filter((x) => x.id !== id);
      if (siguiente.length === 0) setOpen(false);
      return siguiente;
    });
  }

  async function marcarNotificacionLeida(aviso: AvisoItem) {
    if (aviso.notificacionId == null) return;
    try {
      await notificacionesService.marcarLeida(aviso.notificacionId);
      emitDataChanged("notificaciones");
    } catch {
      /* noop */
    }
  }

  async function cerrar(aviso: AvisoItem) {
    await marcarNotificacionLeida(aviso);
    if (aviso.signature) {
      dismissAlert(user?.username ?? null, aviso.id, aviso.signature);
    }
    if (aviso.icon === "draft" && aviso.key) {
      clearDraftKey(aviso.key);
      emitDraftsChanged();
    }
    quitarTarjeta(aviso.id);
  }

  async function revisar(aviso: AvisoItem) {
    if (aviso.notificacionId != null) {
      await marcarNotificacionLeida(aviso);
      if (aviso.signature) {
        dismissAlert(user?.username ?? null, aviso.id, aviso.signature);
      }
      quitarTarjeta(aviso.id);
    } else if (aviso.icon === "draft") {
      // Revisar un borrador navega al formulario y retira la tarjeta, pero no
      // elimina el borrador: el formulario debe abrir con los datos guardados.
      quitarTarjeta(aviso.id);
    }
    if (aviso.nav) onNavigate(aviso.nav, aviso.module, aviso.key);
  }

  const descripcion = loading
    ? "Revisando pendientes…"
    : `${totalPendientes} aviso${totalPendientes === 1 ? "" : "s"} pendiente${totalPendientes === 1 ? "" : "s"} · Ventana ${ventanaLabel}`;

  return (
    <Modal
      open={open}
      onClose={marcarMostrado}
      size="md"
      title="Avisos importantes"
      description={descripcion}
      icon={<Bell size={22} />}
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" onClick={marcarMostrado}>
            Continuar
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {loading && (
          <p className="text-sm" style={{ color: "var(--text-2)" }}>
            Revisando pendientes…
          </p>
        )}
        {!loading && totalPendientes === 0 && (
          <p className="text-sm" style={{ color: "var(--text-2)" }}>
            No hay avisos pendientes.
          </p>
        )}
        {!loading && totalPendientes > 0 && (
          <>
            <div
              className="flex items-center justify-between rounded-xl border px-3 py-2.5"
              style={{ borderColor: "var(--border)", background: "var(--bg-subtle)" }}
            >
              <span className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                Total de avisos pendientes
              </span>
              <span
                className="rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums"
                style={{ background: "var(--brand-600)", color: "#fff" }}
              >
                {totalPendientes}
              </span>
            </div>

            <div className="flex max-h-[55vh] flex-col gap-4 overflow-y-auto pr-1">
              {grupos.map((grupo) => (
                <section key={grupo.modulo}>
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <h3
                      className="text-xs font-bold uppercase tracking-[0.08em]"
                      style={{ color: "var(--text-2)" }}
                    >
                      {grupo.label}
                    </h3>
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums"
                      style={{ background: "var(--brand-100)", color: "var(--brand-700)" }}
                    >
                      {grupo.items.length}
                    </span>
                  </div>
                  <div className="flex flex-col gap-2">
                    {grupo.items.map((aviso) => {
                      const prioridadLabel = aviso.prioridad >= 95
                        ? "Crítica"
                        : aviso.prioridad >= 80
                          ? "Alta"
                          : null;
                      return (
                        <div
                          key={aviso.id}
                          className="flex items-start gap-3 rounded-xl border p-3"
                          style={{ borderColor: "var(--border)", background: "var(--bg-subtle)" }}
                        >
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                            style={{ background: "var(--brand-100)", color: "var(--brand-600)" }}
                          >
                            {aviso.icon === "draft" && <FileText size={16} />}
                            {aviso.icon === "tarea" && <ClipboardList size={16} />}
                            {aviso.icon === "mantenimiento" && <Truck size={16} />}
                            {aviso.icon === "baja" && <Truck size={16} />}
                            {aviso.icon === "solicitud" && <ShieldAlert size={16} />}
                            {aviso.icon === "notificacion" && <Bell size={16} />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                                {aviso.titulo}
                              </p>
                              {prioridadLabel && (
                                <span
                                  className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                                  style={{
                                    background: prioridadLabel === "Crítica" ? "var(--red-light, #fee2e2)" : "var(--warning-100, #fef3c7)",
                                    color: prioridadLabel === "Crítica" ? "var(--red, #b91c1c)" : "var(--warning-700, #92400e)",
                                  }}
                                >
                                  {prioridadLabel}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 text-xs" style={{ color: "var(--text-2)" }}>
                              {aviso.detalle}
                            </p>
                            <div className="mt-2 flex flex-wrap gap-2">
                              <Button size="sm" variant="brand-outline" onClick={() => void revisar(aviso)}>
                                Revisar
                              </Button>
                              <Button size="sm" variant="ghost" onClick={() => void cerrar(aviso)}>
                                <CheckCircle2 size={14} />
                                Confirmar recibido
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
