import { AlertTriangle, ClipboardList, Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { formatFechaCorta } from "@/app/pages/Inventario/components/format";
import type { AsignacionMantenimiento } from "@/types/vehiculos";

interface Props {
  asignacion: AsignacionMantenimiento | null;
  onClose: () => void;
}

const texto = (v?: string | number | null): string =>
  v === null || v === undefined || v === "" ? "—" : String(v);

function fechaHora(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("es-GT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function fecha(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const moneda = (v?: number | null): string =>
  v == null ? "—" : new Intl.NumberFormat("es-GT", { style: "currency", currency: "GTQ" }).format(v);

function normalizarTipo(valor?: string | null): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function esMantenimientoRapido(asignacion: AsignacionMantenimiento): boolean {
  return (
    normalizarTipo(asignacion.mantenimientoTipo).includes("rapido") ||
    normalizarTipo(asignacion.tipoServicio).includes("rapido")
  );
}

function motivoTardanzaDeObservaciones(observaciones?: string | null): string {
  if (!observaciones) return "";

  const lineas = observaciones.split(/\r?\n/);
  for (let i = lineas.length - 1; i >= 0; i -= 1) {
    const linea = lineas[i].trim();
    const match = /^atraso\s*\([^)]*\):\s*(.*)$/i.exec(linea);
    if (match) return match[1].trim();
  }

  return "";
}

function Campo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)", background: "var(--bg-input)" }}>
      <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{label}</p>
      <p className="mt-0.5 text-sm font-medium break-words" style={{ color: "var(--text-1)" }}>{value}</p>
    </div>
  );
}

export function DetalleAsignacionModal({ asignacion, onClose }: Props) {
  if (!asignacion) return null;

  const realizado = asignacion.estado === "Realizado";
  const noRealizado = asignacion.estado === "No lo realizó";
  const esRapido = esMantenimientoRapido(asignacion);
  const motivoTardanza = esRapido ? motivoTardanzaDeObservaciones(asignacion.observaciones) : "";
  const aceptacion = asignacion.aceptada
    ? `Aceptada el ${fechaHora(asignacion.aceptadaEn)}`
    : "No aceptada";

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      variant="glass"
      title="Detalle de la tarea asignada"
      description="Control interno de la tarea encargada al piloto."
      icon={<ClipboardList className="size-6" />}
      className="before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-[var(--grad-primary)]"
      footer={
        <Button variant="brand" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-sm font-bold uppercase tracking-wide" style={{ color: "var(--text-1)" }}>
            Datos de la tarea asignada
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <Campo label="Unidad" value={asignacion.unidad || "—"} />
            <Campo label="Piloto asignado" value={texto(asignacion.pilotoNombre)} />
            <Campo label="Tipo de servicio encargado" value={texto(asignacion.tipoServicio)} />
            <Campo label="Fecha programada" value={fecha(asignacion.fechaProgramada)} />
          </div>
          <div className="mt-2 grid gap-2">
            <Campo label="Instrucciones / Observaciones" value={texto(asignacion.observaciones)} />
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo label="Estado de aceptación" value={aceptacion} />
              <Campo label="Estado final" value={asignacion.estado} />
            </div>
          </div>
        </section>

        {realizado ? (
          <section>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide" style={{ color: "var(--success-600)" }}>
              <Wrench size={16} />
              Registro de mantenimiento realizado
            </h3>
            {esRapido ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Campo label="Fecha" value={fecha(asignacion.mantenimientoFechaIngreso)} />
                  <Campo
                    label="Kilometraje registrado"
                    value={asignacion.mantenimientoKilometraje != null ? `${asignacion.mantenimientoKilometraje.toLocaleString("es-GT")} km` : "—"}
                  />
                  <Campo label="Costo" value={moneda(asignacion.mantenimientoCosto)} />
                </div>
                <div className="mt-2 grid gap-2">
                  <Campo label="Observaciones / Descripción" value={texto(asignacion.mantenimientoDescripcion)} />
                  {motivoTardanza && <Campo label="Motivo de tardanza" value={motivoTardanza} />}
                </div>
              </>
            ) : (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Campo label="Fecha de ingreso" value={fecha(asignacion.mantenimientoFechaIngreso)} />
                  <Campo label="Fecha de retorno" value={fecha(asignacion.mantenimientoFechaRetorno)} />
                  <Campo label="Taller" value={texto(asignacion.mantenimientoTallerNombre)} />
                  <Campo
                    label="Kilometraje registrado"
                    value={asignacion.mantenimientoKilometraje != null ? `${asignacion.mantenimientoKilometraje.toLocaleString("es-GT")} km` : "—"}
                  />
                  <Campo
                    label="Próximo servicio"
                    value={asignacion.mantenimientoKilometrajeProximoServicio != null ? `${asignacion.mantenimientoKilometrajeProximoServicio.toLocaleString("es-GT")} km` : "—"}
                  />
                  <Campo label="Fecha siguiente mantenimiento" value={fecha(asignacion.mantenimientoFechaSiguiente)} />
                  <Campo label="Tipo de aceite" value={texto(asignacion.mantenimientoTipoAceite)} />
                  <Campo label="Costo" value={moneda(asignacion.mantenimientoCosto)} />
                </div>
                <div className="mt-2 grid gap-2">
                  <Campo label="Observaciones" value={texto(asignacion.mantenimientoDescripcion)} />
                  <Campo label="Recomendaciones" value={texto(asignacion.mantenimientoRecomendaciones)} />
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Campo label="Horarios de envío / retorno" value={texto(asignacion.mantenimientoHorarioTurno)} />
                    <Campo label="Piloto que registró" value={texto(asignacion.mantenimientoPilotoPermanente || asignacion.mantenimientoPilotoVoluntario)} />
                  </div>
                </div>
              </>
            )}
          </section>
        ) : (
          <section>
            <div
              className="flex items-start gap-3 rounded-xl border p-3"
              style={{ borderColor: "var(--brand-300)", background: "var(--brand-100)", color: "var(--brand-700)" }}
            >
              <AlertTriangle size={20} className="mt-0.5 shrink-0" style={{ color: "var(--brand-600)" }} />
              <div className="min-w-0">
                <p className="text-sm font-bold">
                  {noRealizado ? "Tarea asignada no realizada" : "Tarea pendiente de completar"}
                </p>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: "var(--text-2)" }}>
                  Servicio encargado: <strong>{texto(asignacion.tipoServicio)}</strong>
                  {asignacion.observaciones ? ` — ${asignacion.observaciones}` : ""}
                </p>
                <p className="mt-1 text-xs" style={{ color: "var(--text-2)" }}>
                  Fecha programada: <strong>{fecha(asignacion.fechaProgramada)}</strong>
                  {noRealizado ? " (incumplida)" : ""}
                </p>
                <p className="mt-1 text-xs" style={{ color: "var(--text-2)" }}>
                  {asignacion.aceptada ? "El piloto sí aceptó la tarea." : "El piloto aún no aceptó la tarea."}
                </p>
              </div>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
