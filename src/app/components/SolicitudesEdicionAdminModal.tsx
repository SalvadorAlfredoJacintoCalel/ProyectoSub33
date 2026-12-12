import { useEffect, useState } from "react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import { apiClient } from "@/services/api/client";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import type { SolicitudEdicion } from "@/types/solicitudEdicion";

const MODULO_LABEL: Record<string, string> = {
  emergencias: "Emergencias",
  vehiculos: "Vehículos",
  inventario: "Inventario",
  personal: "Personal",
  finanzas: "Finanzas",
  donaciones: "Adquisiciones",
  cupones: "Cupones",
};

function referenciaDeSolicitud(s: SolicitudEdicion): string {
  const motivo = (s.motivo ?? "").trim();
  if (motivo.startsWith("[")) {
    const fin = motivo.indexOf("]");
    if (fin > 1) return motivo.slice(1, fin).trim();
  }
  return `#${s.entidadId}`;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export function SolicitudesEdicionAdminModal({ open, onClose }: Props) {
  const [items, setItems] = useState<SolicitudEdicion[]>([]);
  const [loading, setLoading] = useState(false);
  const { toast } = useAlert();

  async function cargar() {
    setLoading(true);
    try {
      setItems(await solicitudEdicionService.pendientes());
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) cargar();
  }, [open]);

  async function aprobar(id: number) {
    try {
      await solicitudEdicionService.aprobar(id);
      toast.success("Edición autorizada por única vez. Se notificó al solicitante.");
      emitDataChanged("notificaciones", "solicitudes");
      await cargar();
    } catch (e) {
      toast.error(getErrorMessage(e, "No se pudo aprobar la solicitud."));
    }
  }

  async function rechazar(id: number) {
    try {
      await apiClient.post<unknown>(`/solicitudes-edicion/${id}/rechazar`, {});
      toast.success("Solicitud rechazada.");
      emitDataChanged("notificaciones", "solicitudes");
      await cargar();
    } catch (e) {
      toast.error(getErrorMessage(e, "No se pudo rechazar la solicitud."));
    }
  }

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Solicitudes de edición pendientes">
      <div className="flex flex-col gap-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm" style={{ color: "var(--text-2)" }}>
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando solicitudes…
          </div>
        ) : items.length === 0 ? (
          <p className="py-8 text-center text-sm" style={{ color: "var(--text-3)" }}>
            No hay solicitudes de edición pendientes.
          </p>
        ) : (
          items.map((s) => {
            const referencia = referenciaDeSolicitud(s);
            return (
              <div
                key={s.solicitudId}
                className="rounded-xl border p-4"
                style={{ borderColor: "var(--border)", background: "var(--bg-card)" }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                      {MODULO_LABEL[s.modulo] ?? s.modulo} · {referencia}
                    </p>
                    <p className="text-xs" style={{ color: "var(--text-2)" }}>
                      <strong style={{ color: "var(--text-1)" }}>{s.solicitanteNombre ?? "Usuario"}</strong>{" "}
                      solicita autorización para editar.
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
                      Módulo: {MODULO_LABEL[s.modulo] ?? s.modulo} · Registro: {referencia} ·{" "}
                      {new Date(s.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => rechazar(s.solicitudId)}>
                      <XCircle className="size-4" /> Rechazar
                    </Button>
                    <Button variant="brand" size="sm" onClick={() => aprobar(s.solicitudId)}>
                      <CheckCircle2 className="size-4" /> Autorizar edición
                    </Button>
                  </div>
                </div>
                <div className="mt-2 rounded-lg px-3 py-2" style={{ background: "var(--bg-hover)" }}>
                  <p className="text-[11px] font-semibold uppercase" style={{ color: "var(--text-3)" }}>
                    Descripción del cambio solicitado
                  </p>
                  <p className="mt-1 text-[13px]" style={{ color: "var(--text-1)" }}>
                    {s.motivo}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}
