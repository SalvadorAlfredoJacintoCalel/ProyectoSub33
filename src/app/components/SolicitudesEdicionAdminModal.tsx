import { useEffect, useState } from "react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { Loader2, CheckCircle2 } from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import { getErrorMessage } from "@/services/errors/errorMessage";
import type { SolicitudEdicion } from "@/types/solicitudEdicion";

const MODULO_LABEL: Record<string, string> = {
  emergencias: "Emergencias",
  vehiculos: "Vehículos",
  inventario: "Inventario",
  personal: "Personal",
  finanzas: "Finanzas",
  donaciones: "Donaciones",
};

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
      toast.success("Solicitud aprobada. Se notificó al solicitante.");
      await cargar();
    } catch (e) {
      toast.error(getErrorMessage(e, "No se pudo aprobar la solicitud."));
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
          items.map((s) => (
            <div
              key={s.solicitudId}
              className="rounded-xl border p-4"
              style={{ borderColor: "var(--border)", background: "var(--bg-card)" }}
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                    {MODULO_LABEL[s.modulo] ?? s.modulo} · #{s.entidadId}
                  </p>
                  <p className="text-xs" style={{ color: "var(--text-2)" }}>
                    {s.solicitanteNombre ?? "Usuario"} solicita autorización para editar.
                  </p>
                </div>
                <Button variant="brand" size="sm" onClick={() => aprobar(s.solicitudId)}>
                  <CheckCircle2 className="size-4" /> Aprobar
                </Button>
              </div>
              <p className="mt-2 text-[13px]" style={{ color: "var(--text-1)" }}>
                {s.motivo}
              </p>
              <p className="mt-1 text-[11px]" style={{ color: "var(--text-3)" }}>
                {new Date(s.createdAt).toLocaleString()}
              </p>
            </div>
          ))
        )}
      </div>
    </Modal>
  );
}
