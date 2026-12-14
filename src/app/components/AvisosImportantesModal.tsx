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

interface AvisoItem {
  id: string;
  titulo: string;
  detalle: string;
  nav?: string;
  module?: string;
  key?: string;
  notificacionId?: number;
  icon: "draft" | "tarea" | "mantenimiento" | "baja" | "solicitud";
}

const NAV_FOR_MODULE: Record<string, string> = {
  emergencias: "emergencias",
  personal: "personal",
  donaciones: "donaciones",
  "libro-donaciones": "donaciones",
  inventario: "inventario",
  vehiculos: "vehiculos",
};

const MAX_AVISOS = 5;

function sessionKey(username?: string | null): string {
  return `sub33.avisos.${username && username.trim() ? username.trim() : "anon"}`;
}

function hasSessionStorage(): boolean {
  return typeof window !== "undefined" && typeof window.sessionStorage !== "undefined";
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
  const loadedRef = useRef(false);

  const shownFlag = useMemo(() => {
    if (!hasSessionStorage()) return "1";
    try {
      return sessionStorage.getItem(sessionKey(user?.username ?? null));
    } catch {
      return "1";
    }
  }, [user?.username]);

  useEffect(() => {
    if (authLoading || !token || !user || shownFlag) return;
    if (loadedRef.current) return;
    loadedRef.current = true;

    setLoading(true);

    const drafts = listDraftsForUser(user?.username ?? null);

    Promise.allSettled([
      notificacionesService.getNotificaciones(),
      isAdmin
        ? vehiculosService.getVehiculos({ pagina: 1, tamanio: 500, estado: "Inactivo" })
        : Promise.resolve({ items: [] as unknown[] }),
      isAdmin ? solicitudEdicionService.pendientes() : Promise.resolve([]),
    ])
      .then(([notifsRes, bajasRes, solicitudesRes]) => {
        const avisos: AvisoItem[] = [];

        for (const d of drafts.slice(0, MAX_AVISOS)) {
          avisos.push({
            id: `draft:${d.key}`,
            titulo: d.label || "Borrador sin enviar",
            detalle: "Tienes un borrador guardado que aún no se envía.",
            nav: NAV_FOR_MODULE[d.module] ?? d.module,
            module: d.module,
            key: d.key,
            icon: "draft",
          });
        }

        const notifs =
          notifsRes.status === "fulfilled" ? (notifsRes.value.items ?? []) : [];

        for (const n of notifs.filter((x) => !x.leida && x.tipo === "mantenimiento_asignado").slice(0, MAX_AVISOS)) {
          avisos.push({
            id: `notif:${n.notificacionId}`,
            titulo: n.titulo,
            detalle: n.mensaje,
            nav: "vehiculos",
            module: "vehiculos",
            key: n.entidadId != null ? `asignacion.${n.entidadId}` : undefined,
            notificacionId: n.notificacionId,
            icon: "tarea",
          });
        }

        for (const n of notifs.filter((x) => !x.leida && ["km", "fecha_proxima", "fecha_vencida"].includes(x.tipo)).slice(0, MAX_AVISOS)) {
          avisos.push({
            id: `notif:${n.notificacionId}`,
            titulo: n.titulo,
            detalle: n.mensaje,
            nav: "vehiculos",
            notificacionId: n.notificacionId,
            icon: "mantenimiento",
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
              icon: "baja",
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
              icon: "solicitud",
            });
          }
        }

        setCards(avisos.slice(0, MAX_AVISOS));
        setOpen(avisos.length > 0);
      })
      .finally(() => setLoading(false));
  }, [user, isAdmin, shownFlag, authLoading, token]);

  function marcarMostrado() {
    // Cierra el modal solo para esta sesión visual. No persiste la supresión:
    // las notificaciones no confirmadas deben volver a mostrarse en el próximo
    // inicio de sesión hasta que el usuario pulse "Confirmar recibido".
    setOpen(false);
  }

  function quitarTarjeta(id: string) {
    setCards((prev) => {
      const siguiente = prev.filter((x) => x.id !== id);
      if (siguiente.length === 0) setOpen(false);
      return siguiente;
    });
  }

  async function cerrar(aviso: AvisoItem) {
    if (aviso.notificacionId != null) {
      try {
        await notificacionesService.marcarLeida(aviso.notificacionId);
        emitDataChanged("notificaciones");
      } catch {
        /* noop */
      }
    }
    if (aviso.icon === "draft" && aviso.key) {
      clearDraftKey(aviso.key);
      emitDraftsChanged();
    }
    quitarTarjeta(aviso.id);
  }

  function revisar(aviso: AvisoItem) {
    // Revisar un borrador navega al formulario y retira la tarjeta, pero no
    // elimina el borrador: el formulario debe abrir con los datos guardados.
    // Si el usuario cancela o cierra el formulario, ese flujo limpia la clave.
    if (aviso.icon === "draft") quitarTarjeta(aviso.id);
    if (aviso.nav) onNavigate(aviso.nav, aviso.module, aviso.key);
  }

  return (
    <Modal
      open={open}
      onClose={marcarMostrado}
      size="md"
      title="Avisos importantes"
      description="Estos pendientes requieren tu atención al iniciar sesión."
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
        {!loading && cards.length === 0 && (
          <p className="text-sm" style={{ color: "var(--text-2)" }}>
            No hay avisos pendientes.
          </p>
        )}
        {cards.map((aviso) => (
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
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                {aviso.titulo}
              </p>
              <p className="mt-0.5 text-xs" style={{ color: "var(--text-2)" }}>
                {aviso.detalle}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" variant="brand-outline" onClick={() => revisar(aviso)}>
                  Revisar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => void cerrar(aviso)}>
                  <CheckCircle2 size={14} />
                  Confirmar recibido
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}
