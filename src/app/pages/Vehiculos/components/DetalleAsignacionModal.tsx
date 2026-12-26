import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, ClipboardList, Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { formatFechaCorta } from "@/app/pages/Inventario/components/format";
import { vehiculosService } from "@/services/vehiculosService";
import type { AsignacionMantenimiento, VehiculoMantenimiento } from "@/types/vehiculos";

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

function Campo({
  label,
  value,
  multiline = false,
}: {
  label: string;
  value: string;
  multiline?: boolean;
}) {
  return (
    <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border)", background: "var(--bg-input)" }}>
      <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>{label}</p>
      <p className={`mt-0.5 text-sm font-medium break-words${multiline ? " whitespace-pre-wrap" : ""}`} style={{ color: "var(--text-1)" }}>{value}</p>
    </div>
  );
}

export function DetalleAsignacionModal({ asignacion, onClose }: Props) {
  const [mantenimientoCompleto, setMantenimientoCompleto] = useState<VehiculoMantenimiento | null>(null);
  const [cargandoMantenimiento, setCargandoMantenimiento] = useState(false);

  const mantenimientoId = asignacion?.mantenimientoId ?? null;
  const vehiculoId = asignacion?.vehiculoId ?? null;
  const esRapido = asignacion ? esMantenimientoRapido(asignacion) : false;

  useEffect(() => {
    let cancelado = false;
    if (!mantenimientoId || !vehiculoId || esRapido) {
      setMantenimientoCompleto(null);
      setCargandoMantenimiento(false);
      return;
    }
    setCargandoMantenimiento(true);
    void (async () => {
      try {
        let lista = await vehiculosService.getMantenimientos(vehiculoId);
        let encontrado = lista.find((m) => m.mantenimientoId === mantenimientoId) ?? null;
        if (!encontrado) {
          lista = await vehiculosService.getMantenimientos(vehiculoId, true);
          encontrado = lista.find((m) => m.mantenimientoId === mantenimientoId) ?? null;
        }
        if (!cancelado) setMantenimientoCompleto(encontrado);
      } catch {
        if (!cancelado) setMantenimientoCompleto(null);
      } finally {
        if (!cancelado) setCargandoMantenimiento(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [mantenimientoId, vehiculoId, esRapido]);

  if (!asignacion) return null;

  const realizado = asignacion.estado === "Realizado";
  const noRealizado = asignacion.estado === "No lo realizó";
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
            ) : mantenimientoCompleto ? (
              <DetalleCompletoMantenimiento m={mantenimientoCompleto} />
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
                {cargandoMantenimiento && (
                  <p className="mt-2 text-xs" style={{ color: "var(--text-3)" }}>
                    Cargando el detalle completo de la hoja de mantenimiento…
                  </p>
                )}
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

function GrupoReporte({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border)" }}>
      <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>{titulo}</p>
      {children}
    </div>
  );
}

function DetalleCompletoMantenimiento({ m }: { m: VehiculoMantenimiento }) {
  const km = (value?: number | null) => (value != null ? `${value.toLocaleString("es-GT")} km` : "—");
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>
          Datos del servicio
        </p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          <Campo label="Fecha de ingreso" value={fecha(m.fechaIngreso)} />
          <Campo label="Fecha de retorno" value={fecha(m.fechaRetorno)} />
          <Campo label="Tipo de mantenimiento" value={texto(m.tipo)} />
          <Campo label="Taller" value={texto(m.tallerNombre)} />
          <Campo label="Estado" value={texto(m.estado)} />
          <Campo label="Costo" value={moneda(m.costo)} />
          <Campo label="Kilometraje actual" value={km(m.kilometraje)} />
          <Campo label="Próximo servicio" value={km(m.kilometrajeProximoServicio)} />
          <Campo label="Fecha siguiente mantenimiento" value={fecha(m.fechaSiguienteMantenimiento)} />
          <Campo label="Tipo de aceite" value={texto(m.tipoAceite)} />
          <Campo label="Km próximo cambio de aceite" value={km(m.kilometrajeProximoCambioAceite)} />
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>
          Reporte descriptivo por sistemas
        </p>
        <div className="space-y-3">
          <GrupoReporte titulo="Pedales y controles">
            <div className="grid gap-2 sm:grid-cols-3">
              <Campo label="Clutch" value={texto(m.pedalesClutch)} />
              <Campo label="Frenos" value={texto(m.pedalesFrenos)} />
              <Campo label="Acelerador" value={texto(m.pedalesAcelerador)} />
            </div>
          </GrupoReporte>
          <GrupoReporte titulo="Fluidos y motor">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <Campo label="Aceite de motor" value={texto(m.aceiteMotor)} />
              <Campo label="Estado de batería" value={texto(m.estadoBateria)} />
              <Campo label="Nivel de refrigerante" value={texto(m.nivelRefrigerante)} />
              <Campo label="Sistema de dirección" value={texto(m.sistemaDireccion)} />
            </div>
          </GrupoReporte>
          <GrupoReporte titulo="Accesorios de emergencia">
            <div className="grid gap-2 sm:grid-cols-2">
              <Campo label="Torreta de luces" value={texto(m.torretaLuces)} />
              <Campo label="Sirena / bocina" value={texto(m.sirenaBocina)} />
            </div>
          </GrupoReporte>
          <GrupoReporte titulo="Inspección estética y carrocería">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Campo label="Espejo izquierdo" value={texto(m.espejoIzquierdo)} />
              <Campo label="Espejo derecho" value={texto(m.espejoDerecho)} />
              <Campo label="Calavera izquierda" value={texto(m.calaveraIzquierda)} />
              <Campo label="Calavera derecha" value={texto(m.calaveraDerecha)} />
              <Campo label="Faro izquierdo" value={texto(m.faroIzquierdo)} />
              <Campo label="Faro derecho" value={texto(m.faroDerecho)} />
            </div>
          </GrupoReporte>
          <GrupoReporte titulo="Bitácora del servicio">
            <div className="grid gap-2">
              <Campo label="Observaciones / descripción" value={texto(m.descripcion)} multiline />
              <Campo label="Recomendaciones" value={texto(m.recomendaciones)} multiline />
            </div>
          </GrupoReporte>
          <GrupoReporte titulo="Control de personal">
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              <Campo label="Piloto permanente" value={texto(m.pilotoPermanente)} />
              <Campo label="Piloto voluntario" value={texto(m.pilotoVoluntario)} />
              <Campo label="Escuadra" value={texto(m.escuadra)} />
              <Campo label="Horario de envío / retorno" value={texto(m.horarioTurno)} />
              <Campo label="Jefe de servicio" value={texto(m.jefeServicio)} />
            </div>
          </GrupoReporte>
        </div>
      </div>
    </div>
  );
}
