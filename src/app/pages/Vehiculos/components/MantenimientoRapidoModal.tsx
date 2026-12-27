import { useEffect, useMemo, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AlertTriangle } from "lucide-react";
import { focusFirstInvalidFieldSoon } from "@/app/components/ui/fieldError";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";
import { useAuth } from "@/context/AuthContext";
import type { AsignacionMantenimiento, Vehiculo, VehiculoMantenimiento, VehiculoMantenimientoCreate } from "@/types/vehiculos";

interface Props {
  open: boolean;
  vehiculo: Vehiculo | null;
  asignacion?: AsignacionMantenimiento | null;
  mantenimiento?: VehiculoMantenimiento | null;
  onClose: () => void;
  onSubmit: (data: VehiculoMantenimientoCreate) => Promise<void>;
  readOnly?: boolean;
}

function etiquetaUnidad(v: Vehiculo): string {
  const base = `${v.marca} ${v.modelo}`.trim();
  if (v.noUnidad) return `Unidad ${v.noUnidad} · ${base}`;
  if (v.placa) return `Placa ${v.placa} · ${base}`;
  if (v.codigo) return `#${v.codigo} · ${base}`;
  return base;
}

function diffDias(a: string, b: string): number {
  const da = new Date(`${a}T00:00:00`);
  const db = new Date(`${b}T00:00:00`);
  if (Number.isNaN(da.getTime()) || Number.isNaN(db.getTime())) return 0;
  return Math.round((da.getTime() - db.getTime()) / 86400000);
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

const campoBase = "w-full min-w-0 rounded-lg border px-3 py-2 text-sm outline-none";

const campoEditable = "bg-[#ffffff] text-[#14284b] focus:ring-2 focus:ring-[#14284b]/15";

const campoLectura = "cursor-not-allowed border-[#d5d9e0] bg-[#f3f5f8] text-[#5d6676]";

export function MantenimientoRapidoModal({ open, vehiculo, asignacion, mantenimiento, onClose, onSubmit, readOnly = false }: Props) {
  const { user } = useAuth();
  const hoy = guatemalaTodayISO();
  const soloLectura = readOnly === true;
  const [fecha, setFecha] = useState(hoy);
  const [costo, setCosto] = useState("0");
  const [descripcion, setDescripcion] = useState("");
  const [motivoTardanza, setMotivoTardanza] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const descripcionRef = useRef<HTMLTextAreaElement | null>(null);

  const fechaProgramada = asignacion?.fechaProgramada ? asignacion.fechaProgramada.slice(0, 10) : "";
  const quienHizo = (mantenimiento?.pilotoPermanente || mantenimiento?.pilotoVoluntario || user?.name || user?.username || "").trim();

  useEffect(() => {
    if (!open) return;
    const fechaRegistro = mantenimiento?.fechaIngreso?.slice(0, 10) ?? "";
    setFecha(fechaRegistro || hoy);
    setCosto(mantenimiento ? String(mantenimiento.costo ?? 0) : "0");
    setDescripcion(mantenimiento?.descripcion ?? "");
    setMotivoTardanza(mantenimiento ? motivoTardanzaDeObservaciones(asignacion?.observaciones) : "");
    setErrors({});
    if (soloLectura) return;
    const timer = setTimeout(() => descripcionRef.current?.focus(), 80);
    return () => clearTimeout(timer);
  }, [open, vehiculo, asignacion, mantenimiento, hoy, soloLectura]);

  const diasAtraso = useMemo(() => {
    if (!fechaProgramada) return 0;
    const diasHoy = diffDias(hoy, fechaProgramada);
    const diasFecha = fecha ? diffDias(fecha, fechaProgramada) : 0;
    const dias = mantenimiento ? diasFecha : Math.max(diasHoy, diasFecha);
    return Math.max(0, dias);
  }, [fechaProgramada, fecha, hoy, mantenimiento]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (soloLectura) return;
    const next: Record<string, string> = {};
    const costoTrim = costo.trim();
    const costoNum = Number(costoTrim);
    if (!vehiculo) next.general = "No se pudo determinar la unidad.";
    if (!fecha || fecha > hoy) next.fecha = "Indica una fecha válida (no futura).";
    if (!descripcion.trim()) next.descripcion = "La descripción es obligatoria.";
    if (costoTrim === "") next.costo = "El costo es obligatorio.";
    else if (!Number.isFinite(costoNum) || costoNum < 0) next.costo = "Indica un costo válido (0 o mayor).";
    if (diasAtraso > 0 && !motivoTardanza.trim()) next.motivoTardanza = "Especifica el motivo de la tardanza.";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidFieldSoon();
      return;
    }

    setGuardando(true);
    try {
      await onSubmit({
        vehiculoId: vehiculo?.vehiculoId ?? null,
        tipo: "Mantenimiento rápido",
        fechaIngreso: fecha,
        fechaRetorno: fecha,
        kilometraje: mantenimiento?.kilometraje ?? vehiculo?.kilometraje ?? null,
        descripcion: descripcion.trim(),
        costo: costoNum,
        estado: "Finalizado",
        tipoAceite: null,
        kilometrajeProximoServicio: null,
        pilotoPermanente: quienHizo || null,
        motivoTardanza: diasAtraso > 0 ? motivoTardanza.trim() : null,
        diasAtraso,
      });
      onClose();
    } catch (err) {
      setErrors((p) => ({ ...p, general: getErrorMessage(err, "No se pudo guardar el mantenimiento. Intenta de nuevo.") }));
      focusFirstInvalidFieldSoon();
    } finally {
      setGuardando(false);
    }
  }

  const unitLabel = vehiculo ? etiquetaUnidad(vehiculo) : "—";
  const bordeEditable = (invalido: string | undefined) => (invalido ? "#b3261e" : "#d5d9e0");

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        if (!o && !guardando) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay
          className="fixed inset-0 z-[var(--z-modal)] data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0"
          style={{
            background:
              "radial-gradient(circle at center, rgba(211,47,47,0.12), transparent 70%), rgba(0,0,0,0.45)",
          }}
        />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-1/2 z-[var(--z-modal)] flex max-h-[90vh] w-full max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[10px] border-x border-b border-[#d5d9e0] bg-[#ffffff] shadow-[0_24px_60px_rgba(20,40,75,0.35)] data-[state=open]:animate-morph-enter data-[state=closed]:animate-morph-exit"
        >
          <header className="flex shrink-0 items-center justify-between gap-3 border-t-4 border-t-[#b3261e] border-b border-[#d5d9e0] bg-[#ffffff] px-5 py-4">
            <Dialog.Title className="min-w-0 text-[17px] font-bold leading-tight" style={{ color: "#14284b" }}>
              {soloLectura ? "Detalle de Asignación (Mantenimiento Rápido)" : "Asignación (Mantenimiento Rápido)"}
            </Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[#5d6676] transition-colors hover:bg-[#f3f5f8] hover:text-[#14284b]"
              >
                <span aria-hidden="true" className="text-xl leading-none">×</span>
              </button>
            </Dialog.Close>
          </header>

          <form
            id="mant-rapido-form"
            onSubmit={handleSubmit}
            className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto overflow-x-hidden p-5"
          >
            {errors.general && (
              <p
                role="alert"
                className="rounded-lg border px-3 py-2 text-xs font-medium"
                style={{ borderColor: "#b3261e", color: "#b3261e", background: "#fdf2f1" }}
              >
                {errors.general}
              </p>
            )}

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                Unidad asignada
              </label>
              <input
                value={unitLabel}
                readOnly
                aria-readonly="true"
                className={`${campoBase} ${campoLectura}`}
              />
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                Responsable asignado
              </label>
              <input
                value={quienHizo || "Usuario en sesión"}
                readOnly
                aria-readonly="true"
                className={`${campoBase} ${campoLectura}`}
              />
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                Descripción de Mantenimiento Rápido <span style={{ color: "#b3261e" }}>*</span>
              </label>
              <textarea
                ref={descripcionRef}
                value={descripcion}
                onChange={(e) => {
                  setDescripcion(e.target.value);
                  setErrors((p) => ({ ...p, descripcion: "" }));
                }}
                rows={4}
                maxLength={500}
                disabled={soloLectura}
                placeholder="Describe el mantenimiento realizado…"
                aria-invalid={errors.descripcion ? true : undefined}
                className={`${campoBase} ${soloLectura ? campoLectura : campoEditable} min-h-[96px] resize-y`}
                style={{ borderColor: bordeEditable(errors.descripcion) }}
              />
              {errors.descripcion && (
                <p className="mt-1 text-xs" style={{ color: "#b3261e" }}>{errors.descripcion}</p>
              )}
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                Fecha realizada del mantenimiento <span style={{ color: "#b3261e" }}>*</span>
              </label>
              <input
                type="date"
                value={fecha}
                max={hoy}
                disabled={soloLectura}
                onChange={(e) => {
                  setFecha(e.target.value);
                  setErrors((p) => ({ ...p, fecha: "" }));
                }}
                aria-invalid={errors.fecha ? true : undefined}
                className={`${campoBase} ${soloLectura ? campoLectura : campoEditable}`}
                style={{ borderColor: bordeEditable(errors.fecha) }}
              />
              {fechaProgramada && (
                <p className="mt-1 text-xs" style={{ color: "#5d6676" }}>
                  Fecha programada en la orden: {fechaProgramada}
                </p>
              )}
              {errors.fecha && <p className="mt-1 text-xs" style={{ color: "#b3261e" }}>{errors.fecha}</p>}
            </div>

            <div className="min-w-0">
              <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                Costo (Q) <span style={{ color: "#b3261e" }}>*</span>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={costo}
                disabled={soloLectura}
                onChange={(e) => {
                  setCosto(e.target.value);
                  setErrors((p) => ({ ...p, costo: "" }));
                }}
                aria-invalid={errors.costo ? true : undefined}
                placeholder="0.00"
                className={`${campoBase} ${soloLectura ? campoLectura : campoEditable}`}
                style={{ borderColor: bordeEditable(errors.costo) }}
              />
              <p className="mt-1 text-xs" style={{ color: "#5d6676" }}>
                Ingresa 0 si el mantenimiento no tuvo costo.
              </p>
              {errors.costo && <p className="mt-1 text-xs" style={{ color: "#b3261e" }}>{errors.costo}</p>}
            </div>

            {diasAtraso > 0 && (
              <div className="min-w-0 rounded-lg border p-3 text-xs" style={{ background: "#fff7e6", borderColor: "#d97706" }}>
                <div className="mb-1 flex items-center gap-1.5 font-semibold" style={{ color: "#b45309" }}>
                  <AlertTriangle size={14} /> Registro con atraso
                </div>
                <p style={{ color: "#334155" }}>
                  Este registro supera la fecha programada por <strong>{diasAtraso} día(s)</strong>. Especifique el motivo de la
                  tardanza; esta justificación quedará adjunta en la orden y disponible para evaluación o levantamiento de acta
                  por la Jefatura de la Subestación 33.
                </p>
              </div>
            )}

            {diasAtraso > 0 && (
              <div className="min-w-0">
                <label className="mb-1 block text-xs font-semibold" style={{ color: "#5d6676" }}>
                  Motivo de la tardanza <span style={{ color: "#b3261e" }}>*</span>
                </label>
                <textarea
                  value={motivoTardanza}
                  disabled={soloLectura}
                  onChange={(e) => {
                    setMotivoTardanza(e.target.value);
                    setErrors((p) => ({ ...p, motivoTardanza: "" }));
                  }}
                  rows={2}
                  placeholder="Ej. La unidad permaneció en servicio de emergencia; no se liberó en la fecha prevista."
                  aria-invalid={errors.motivoTardanza ? true : undefined}
                  className={`${campoBase} ${soloLectura ? campoLectura : campoEditable} min-h-[64px] resize-y`}
                  style={{ borderColor: bordeEditable(errors.motivoTardanza) }}
                />
                {errors.motivoTardanza && (
                  <p className="mt-1 text-xs" style={{ color: "#b3261e" }}>{errors.motivoTardanza}</p>
                )}
              </div>
            )}
          </form>

          <footer className="flex shrink-0 flex-col-reverse gap-2 border-t border-[#d5d9e0] bg-[#f3f5f8] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={guardando}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg border border-[#d5d9e0] bg-white px-4 text-sm font-semibold text-[#1c2330] transition-colors hover:bg-[#f8fafc] disabled:opacity-60 sm:w-auto"
            >
              Cerrar
            </button>
            {!soloLectura && (
              <button
                type="submit"
                form="mant-rapido-form"
                disabled={guardando}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-[#b3261e] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#961f19] disabled:opacity-60 sm:w-auto"
              >
                {guardando ? "Guardando…" : "Guardar mantenimiento rápido"}
              </button>
            )}
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
