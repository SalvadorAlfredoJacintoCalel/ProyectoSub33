import { useEffect, useState } from "react";
import { CheckCircle2, ClipboardList, Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { vehiculosService } from "@/services/vehiculosService";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { formatFechaCorta } from "@/app/pages/Inventario/components/format";
import type { AsignacionMantenimiento } from "@/types/vehiculos";

interface Props {
  open: boolean;
  asignacionId: number | null;
  onClose: () => void;
  onRegistrarMantenimiento: (asignacion: AsignacionMantenimiento) => void;
  onAceptada: () => void;
}

function normalizarTipo(valor?: string | null): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function esAsignacionRapida(asignacion: AsignacionMantenimiento): boolean {
  return (
    normalizarTipo(asignacion.tipoServicio).includes("rapido") ||
    normalizarTipo(asignacion.mantenimientoTipo).includes("rapido")
  );
}

function Campo({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-3)" }}>
        {label}
      </span>
      <span style={{ fontSize: 13, fontWeight: 500, color: "var(--text-1)", wordBreak: "break-word" }}>{value || "—"}</span>
    </div>
  );
}

export function AceptarAsignacionModal({
  open,
  asignacionId,
  onClose,
  onRegistrarMantenimiento,
  onAceptada,
}: Props) {
  const { toast } = useAlert();
  const [asignacion, setAsignacion] = useState<AsignacionMantenimiento | null>(null);
  const [loading, setLoading] = useState(false);
  const [aceptando, setAceptando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || asignacionId == null) return;
    setError(null);
    setAsignacion(null);
    setLoading(true);
    vehiculosService
      .getAsignacion(asignacionId)
      .then((a) =>
        setAsignacion(a ? { ...a, tipoServicio: a.tipoServicio || a.mantenimientoTipo || "" } : a),
      )
      .catch(() => setError("No se pudo cargar la tarea asignada."))
      .finally(() => setLoading(false));
  }, [open, asignacionId]);

  async function aceptar() {
    if (asignacionId == null) return;
    setAceptando(true);
    setError(null);
    try {
      await vehiculosService.aceptarAsignacion(asignacionId);
      setAsignacion((prev) =>
        prev ? { ...prev, aceptada: true, aceptadaEn: new Date().toISOString(), estado: "Aceptada" } : prev,
      );
      toast.success("Tarea aceptada.");
      onAceptada();
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo aceptar la tarea."));
    } finally {
      setAceptando(false);
    }
  }

  async function aceptarYRegistrar() {
    if (asignacionId == null || asignacion == null) return;
    setAceptando(true);
    setError(null);
    try {
      if (!asignacion.aceptada && !asignacion.mantenimientoId) {
        await vehiculosService.aceptarAsignacion(asignacionId);
        onAceptada();
      }
      registrar(asignacion);
    } catch (e) {
      setError(getErrorMessage(e, "No se pudo aceptar la tarea."));
    } finally {
      setAceptando(false);
    }
  }

  function registrar(a: AsignacionMantenimiento) {
    onRegistrarMantenimiento(
      esAsignacionRapida(a) ? { ...a, tipoServicio: "Mantenimiento rápido" } : a,
    );
  }

  const completada = Boolean(asignacion?.mantenimientoId);
  const aceptada = Boolean(asignacion?.aceptada) || completada;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Tarea de mantenimiento"
      description="Revisa los detalles de la unidad asignada y confirma la tarea."
      icon={<ClipboardList size={22} />}
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:justify-end sm:gap-3">
          <Button variant="outline" onClick={onClose}>
            Cerrar
          </Button>
          {!completada && !aceptada && (
            <>
              <Button variant="outline" loading={aceptando} onClick={() => void aceptar()}>
                <CheckCircle2 size={16} />
                Aceptar orden
              </Button>
              <Button variant="brand" loading={aceptando} onClick={() => void aceptarYRegistrar()}>
                <Wrench size={16} />
                Aceptar y registrar ahora
              </Button>
            </>
          )}
          {aceptada && !completada && (
            <Button
              variant="brand-outline"
              onClick={() => asignacion && registrar(asignacion)}
            >
              <Wrench size={16} />
              Registrar mantenimiento
            </Button>
          )}
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {loading && <p className="text-sm" style={{ color: "var(--text-2)" }}>Cargando tarea…</p>}

        {asignacion && (
          <>
            <div
              className="flex items-start gap-3 rounded-xl border p-3"
              style={{ borderColor: "var(--border)", background: "var(--bg-subtle)" }}
            >
              <CheckCircle2
                size={20}
                style={{ color: aceptada ? "var(--success-600)" : "var(--text-3)", flexShrink: 0, marginTop: 2 }}
              />
              <div>
                <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                  {aceptada ? "Tarea aceptada" : "Tarea pendiente de aceptar"}
                </p>
                <p className="text-xs" style={{ color: "var(--text-2)" }}>
                  {aceptada
                    ? asignacion.aceptadaEn
                      ? `Aceptada el ${formatFechaCorta(asignacion.aceptadaEn)}`
                      : "Completada con hoja de mantenimiento."
                    : "Confirma para que el administrador sepa que llevarás la unidad."}
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Campo label="Unidad" value={asignacion.unidad} />
              <Campo label="Tipo de servicio" value={asignacion.tipoServicio} />
              <Campo label="Fecha programada" value={formatFechaCorta(asignacion.fechaProgramada)} />
              <Campo label="Piloto" value={asignacion.pilotoNombre ?? "—"} />
            </div>

            {asignacion.observaciones && (
              <Campo label="Instrucciones" value={asignacion.observaciones} />
            )}
          </>
        )}

        {error && (
          <p className="text-sm" style={{ color: "var(--danger-600)" }}>
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
