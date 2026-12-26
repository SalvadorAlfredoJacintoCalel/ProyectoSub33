import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { DraftBanner } from "@/app/components/ui/DraftBanner";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { focusFirstInvalidFieldSoon } from "@/app/components/ui/fieldError";
import { readDraftValue } from "@/services/drafts/draftRegistry";
import { useAuth } from "@/context/AuthContext";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { ApiError, crearCatalogo, getCatalogo } from "@/services/configuracionService";
import { finanzasService } from "@/services/finanzasService";
import type {
  CatalogoItem,
  EstadoMantenimiento,
  TipoMantenimiento,
  Vehiculo,
  VehiculoMantenimiento,
  VehiculoMantenimientoCreate,
} from "@/types/vehiculos";

interface FormState {
  tallerNombre: string;
  tipo: TipoMantenimiento;
  fechaIngreso: string;
  fechaRetorno: string;
  kilometraje: string;
  tipoAceite: string;
  kilometrajeProximoCambioAceite: string;
  kilometrajeProximoServicio: string;
  fechaSiguienteMantenimiento: string;
  descripcion: string;
  costo: string;
  estado: EstadoMantenimiento;
  pedalesClutch: string;
  pedalesFrenos: string;
  pedalesAcelerador: string;
  aceiteMotor: string;
  estadoBateria: string;
  nivelRefrigerante: string;
  sistemaDireccion: string;
  torretaLuces: string;
  sirenaBocina: string;
  espejoIzquierdo: string;
  espejoDerecho: string;
  calaveraIzquierda: string;
  calaveraDerecha: string;
  faroIzquierdo: string;
  faroDerecho: string;
  recomendaciones: string;
  pilotoPermanente: string;
  pilotoVoluntario: string;
  escuadra: string;
  turnoInicio: string;
  turnoFin: string;
  jefeServicio: string;
}

const EMPTY: FormState = {
  tallerNombre: "",
  tipo: "Preventivo",
  fechaIngreso: "",
  fechaRetorno: "",
  kilometraje: "",
  tipoAceite: "",
  kilometrajeProximoCambioAceite: "",
  kilometrajeProximoServicio: "",
  fechaSiguienteMantenimiento: "",
  descripcion: "",
  costo: "0",
  estado: "En proceso",
  pedalesClutch: "",
  pedalesFrenos: "",
  pedalesAcelerador: "",
  aceiteMotor: "",
  estadoBateria: "",
  nivelRefrigerante: "",
  sistemaDireccion: "",
  torretaLuces: "",
  sirenaBocina: "",
  espejoIzquierdo: "",
  espejoDerecho: "",
  calaveraIzquierda: "",
  calaveraDerecha: "",
  faroIzquierdo: "",
  faroDerecho: "",
  recomendaciones: "",
  pilotoPermanente: "",
  pilotoVoluntario: "",
  escuadra: "",
  turnoInicio: "",
  turnoFin: "",
  jefeServicio: "",
};

function fromMantenimiento(m: VehiculoMantenimiento): FormState {
  return {
    tallerNombre: m.tallerNombre ?? "",
    tipo: m.tipo,
    fechaIngreso: m.fechaIngreso.slice(0, 10),
    fechaRetorno: m.fechaRetorno ? m.fechaRetorno.slice(0, 10) : "",
    kilometraje: m.kilometraje != null ? String(m.kilometraje) : "",
    tipoAceite: m.tipoAceite ?? "",
    kilometrajeProximoCambioAceite: m.kilometrajeProximoCambioAceite != null ? String(m.kilometrajeProximoCambioAceite) : "",
    kilometrajeProximoServicio: m.kilometrajeProximoServicio != null ? String(m.kilometrajeProximoServicio) : "",
    fechaSiguienteMantenimiento: m.fechaSiguienteMantenimiento ? m.fechaSiguienteMantenimiento.slice(0, 10) : "",
    descripcion: m.descripcion ?? "",
    costo: String(m.costo ?? 0),
    estado: m.estado,
    pedalesClutch: m.pedalesClutch ?? "",
    pedalesFrenos: m.pedalesFrenos ?? "",
    pedalesAcelerador: m.pedalesAcelerador ?? "",
    aceiteMotor: m.aceiteMotor ?? "",
    estadoBateria: m.estadoBateria ?? "",
    nivelRefrigerante: m.nivelRefrigerante ?? "",
    sistemaDireccion: m.sistemaDireccion ?? "",
    torretaLuces: m.torretaLuces ?? "",
    sirenaBocina: m.sirenaBocina ?? "",
    espejoIzquierdo: m.espejoIzquierdo ?? "",
    espejoDerecho: m.espejoDerecho ?? "",
    calaveraIzquierda: m.calaveraIzquierda ?? "",
    calaveraDerecha: m.calaveraDerecha ?? "",
    faroIzquierdo: m.faroIzquierdo ?? "",
    faroDerecho: m.faroDerecho ?? "",
    recomendaciones: m.recomendaciones ?? "",
    pilotoPermanente: m.pilotoPermanente ?? "",
    pilotoVoluntario: m.pilotoVoluntario ?? "",
    escuadra: m.escuadra ?? "",
    turnoInicio: parseHorario(m.horarioTurno)[0],
    turnoFin: parseHorario(m.horarioTurno)[1],
    jefeServicio: m.jefeServicio ?? "",
  };
}

const nil = (value: string) => value.trim() || null;
const normalizarNombre = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

function esTipoRapido(valor?: string | null): boolean {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .includes("rapido");
}

function parseHorario(value?: string | null): [string, string] {
  if (!value) return ["", ""];
  const partes = value.split(/[-–—]/).map((p) => p.trim()).filter(Boolean);
  if (partes.length >= 2) return [partes[0], partes[1]];
  return [partes[0] ?? "", ""];
}

function fechaHoy() {
  const ahora = new Date();
  const mes = String(ahora.getMonth() + 1).padStart(2, "0");
  const dia = String(ahora.getDate()).padStart(2, "0");
  return `${ahora.getFullYear()}-${mes}-${dia}`;
}

function formatUnidad(v: Vehiculo): string {
  return [
    v.noUnidad ? `Unidad ${v.noUnidad}` : v.codigo ? `Código ${v.codigo}` : null,
    `${v.marca} ${v.modelo}${v.anio ? ` ${v.anio}` : ""}`.trim(),
    v.placa ? `Placa ${v.placa}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

interface Props {
  open: boolean;
  onClose: () => void;
  vehiculo: Vehiculo | null;
  mantenimiento: VehiculoMantenimiento | null;
  talleres: CatalogoItem[];
  vehiculos?: Vehiculo[];
  onSubmit: (data: VehiculoMantenimientoCreate) => Promise<VehiculoMantenimiento | void>;
  onTallerCreado?: () => void;
  readOnly?: boolean;
  onFinalizar?: (mantenimientoId: number) => Promise<void>;
}

export function MantenimientoModal({
  open,
  onClose,
  vehiculo,
  mantenimiento,
  talleres,
  vehiculos = [],
  onSubmit,
  onTallerCreado,
  readOnly = false,
  onFinalizar,
}: Props) {
  const [form, setForm] = useState<FormState>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [tiposMantenimiento, setTiposMantenimiento] = useState<CatalogoItem[]>([]);
  const [vehiculoIdSel, setVehiculoIdSel] = useState<number | null>(null);
  const finalizeRef = useRef(false);
  const unidadKmRef = useRef<number | null>(null);
  const formId = useId();
  const { toast } = useAlert();
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const puedeElegirUnidad = isAdmin && !mantenimiento && !readOnly;
  const submitLock = useSubmitLock();
  const baselineRef = useRef<FormState>(EMPTY);
  const errorRef = useRef<HTMLParagraphElement>(null);

  function showError(message: string) {
    setError(message);
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        errorRef.current?.focus({ preventScroll: true });
      });
    });
  }
  const draftKey = mantenimiento
    ? `mantenimiento.edit.${mantenimiento.mantenimientoId}`
    : "mantenimiento.create";
  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baselineRef.current),
    [form]
  );
  const { draft, savedAt, online, save, clear } = useFormDraft<FormState>(draftKey, {
    module: "vehiculos",
    label: mantenimiento ? "Editar mantenimiento" : "Nuevo mantenimiento",
    entityId: mantenimiento ? String(mantenimiento.mantenimientoId) : null,
    username: user?.username ?? null,
    dirty,
  });

  useEffect(() => {
    if (!open) return;
    getCatalogo("tipos-mantenimiento")
      .then((lista) => setTiposMantenimiento(lista.filter((t) => !esTipoRapido(t.nombre))))
      .catch(() => undefined);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (mantenimiento) {
      const base = fromMantenimiento(mantenimiento);
      baselineRef.current = base;
      setForm(readOnly ? base : readDraftValue<FormState>(`mantenimiento.edit.${mantenimiento.mantenimientoId}`) ?? base);
    } else if (readOnly) {
      baselineRef.current = EMPTY;
      setForm(EMPTY);
    } else {
      const guardado = readDraftValue<FormState>("mantenimiento.create") ?? EMPTY;
      const nombrePiloto = (user?.name ?? user?.username ?? "").trim();
      const inicial =
        nombrePiloto && !guardado.pilotoPermanente
          ? { ...guardado, pilotoPermanente: nombrePiloto }
          : guardado;
      baselineRef.current = inicial;
      setForm(inicial);
    }
    setVehiculoIdSel(vehiculo?.vehiculoId ?? null);
    setError(null);
    setFieldErrors({});
    finalizeRef.current = false;
    unidadKmRef.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mantenimiento, readOnly]);

  useEffect(() => {
    if (!open || readOnly) return;
    if (!dirty) {
      clear();
      return;
    }
    save(form);
  }, [form, dirty, open, save, clear, readOnly]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const clearFieldError = (key: string) =>
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

  async function resolverTallerId(): Promise<number | null> {
    const nombre = form.tallerNombre.trim().replace(/\s+/g, " ");
    if (!nombre) return null;

    const existente = talleres.find((t) => normalizarNombre(t.nombre) === normalizarNombre(nombre));
    if (existente) return existente.id;

    try {
      const creado = await crearCatalogo("talleres", nombre);
      onTallerCreado?.();
      return creado.id;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const lista = await getCatalogo("talleres");
        const coincidencia = lista.find((t) => normalizarNombre(t.nombre) === normalizarNombre(nombre));
        if (coincidencia) return coincidencia.id;
      }
      throw error;
    }
  }

  const opcionesVehiculo = useMemo(() => {
    const activos = vehiculos.filter((v) => v.estado === "Activo");
    if (vehiculo && !activos.some((v) => v.vehiculoId === vehiculo.vehiculoId)) {
      return [vehiculo, ...activos];
    }
    return activos;
  }, [vehiculos, vehiculo]);

  const vehiculoActual = useMemo(() => {
    if (!puedeElegirUnidad) return vehiculo;
    if (vehiculoIdSel == null) return null;
    const encontrado = vehiculos.find((v) => v.vehiculoId === vehiculoIdSel);
    if (encontrado) return encontrado;
    return vehiculo && vehiculo.vehiculoId === vehiculoIdSel ? vehiculo : null;
  }, [puedeElegirUnidad, vehiculo, vehiculos, vehiculoIdSel]);

  const esRapido = esTipoRapido(form.tipo);

  // Prellena el kilometraje actual con el odómetro de la unidad seleccionada al
  // crear la hoja y cada vez que el administrador cambia de unidad. Queda editable.
  useEffect(() => {
    if (!open || mantenimiento) return;
    if (!vehiculoActual) return;
    const km = String(vehiculoActual.kilometraje ?? 0);
    if (unidadKmRef.current === vehiculoActual.vehiculoId) return;
    unidadKmRef.current = vehiculoActual.vehiculoId;
    baselineRef.current = { ...baselineRef.current, kilometraje: km };
    setForm((p) => ({ ...p, kilometraje: km }));
  }, [open, mantenimiento, vehiculoActual]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (readOnly) return;
    const fe: Record<string, string> = {};
    if (!form.fechaIngreso) fe.fechaIngreso = "La fecha de registro es obligatoria.";
    if (puedeElegirUnidad && !vehiculoActual) fe.vehiculo = "Selecciona la unidad a la que se le registrará el mantenimiento.";
    if (!esRapido && !form.tipoAceite.trim()) fe.tipoAceite = "El tipo de aceite es obligatorio.";
    if (!form.kilometraje.trim()) fe.kilometraje = "El kilometraje actual es obligatorio.";
    if (!esRapido && !form.kilometrajeProximoServicio.trim()) fe.kilometrajeProximoServicio = "El kilometraje próximo de servicio es obligatorio.";
    if (esRapido && !form.descripcion.trim()) fe.descripcion = "El detalle del trabajo realizado es obligatorio.";
    setFieldErrors(fe);
    if (Object.keys(fe).length > 0) {
      setError("Completa los campos obligatorios marcados.");
      focusFirstInvalidFieldSoon();
      return;
    }
    setError(null);
    if (!submitLock.tryLock()) return;
    setSaving(true);
    const finalizando = Boolean(mantenimiento) && (mantenimiento?.estado === "En proceso" || finalizeRef.current);
    const finalizarPorEndpoint = finalizando && Boolean(mantenimiento && onFinalizar);
    try {
      let tallerId: number | null = null;
      try {
        tallerId = await resolverTallerId();
      } catch (error) {
        showError(getErrorMessage(error, "No se pudo guardar el taller. Intenta de nuevo."));
        return;
      }

      const guardado = await onSubmit({
        vehiculoId: vehiculoActual?.vehiculoId ?? null,
        tallerId,
        tipo: form.tipo,
        fechaIngreso: form.fechaIngreso,
        fechaRetorno: finalizando ? form.fechaRetorno || fechaHoy() : form.fechaRetorno || null,
        kilometraje: form.kilometraje ? Number(form.kilometraje) : null,
        tipoAceite: nil(form.tipoAceite),
        kilometrajeProximoCambioAceite: form.kilometrajeProximoCambioAceite
          ? Number(form.kilometrajeProximoCambioAceite)
          : null,
        kilometrajeProximoServicio: form.kilometrajeProximoServicio
          ? Number(form.kilometrajeProximoServicio)
          : null,
        fechaSiguienteMantenimiento: form.fechaSiguienteMantenimiento || null,
        descripcion: nil(form.descripcion),
        costo: Number(form.costo) || 0,
        estado: finalizarPorEndpoint
          ? (mantenimiento?.estado ?? "En proceso")
          : finalizando
            ? "Finalizado"
            : (mantenimiento?.estado ?? "En proceso"),
        pedalesClutch: nil(form.pedalesClutch),
        pedalesFrenos: nil(form.pedalesFrenos),
        pedalesAcelerador: nil(form.pedalesAcelerador),
        aceiteMotor: nil(form.aceiteMotor),
        nivelRefrigerante: nil(form.nivelRefrigerante),
        sistemaDireccion: nil(form.sistemaDireccion),
        torretaLuces: nil(form.torretaLuces),
        sirenaBocina: nil(form.sirenaBocina),
        espejoIzquierdo: nil(form.espejoIzquierdo),
        espejoDerecho: nil(form.espejoDerecho),
        calaveraIzquierda: nil(form.calaveraIzquierda),
        calaveraDerecha: nil(form.calaveraDerecha),
        faroIzquierdo: nil(form.faroIzquierdo),
        faroDerecho: nil(form.faroDerecho),
        recomendaciones: nil(form.recomendaciones),
        pilotoPermanente: nil(form.pilotoPermanente),
        horarioTurno: form.turnoInicio || form.turnoFin
          ? `${form.turnoInicio}${form.turnoFin ? ` - ${form.turnoFin}` : ""}`
          : null,
      });

      const mantenimientoId = (guardado && guardado.mantenimientoId) ?? mantenimiento?.mantenimientoId;
      const costo = Number(form.costo) || 0;
      if (costo > 0 && mantenimientoId) {
        const nombreUnidad = vehiculoActual
          ? (vehiculoActual.noUnidad ?? vehiculoActual.placa ?? `${vehiculoActual.marca} ${vehiculoActual.modelo}`.trim())
          : "vehículo";
        try {
          await finanzasService.crearGastoDesdeMantenimiento(
            mantenimientoId,
            costo,
            `Mantenimiento - ${nombreUnidad}`,
          );
        } catch {
          toast.warning("El gasto de mantenimiento no pudo registrarse en Finanzas.");
        }
      }
      if (finalizarPorEndpoint && mantenimiento && onFinalizar) {
        await onFinalizar(mantenimiento.mantenimientoId);
      }
      clear();
      onClose();
    } catch (e) {
      showError(getErrorMessage(e, "No se pudo guardar la hoja de mantenimiento. Revisa los datos e intenta de nuevo."));
    } finally {
      setSaving(false);
      submitLock.unlock();
      finalizeRef.current = false;
    }
  }

  function handleCancel() {
    if (!readOnly) clear();
    onClose();
  }

  const unidad = vehiculoActual
    ? [
        vehiculoActual.noUnidad ? `Unidad ${vehiculoActual.noUnidad}` : vehiculoActual.codigo ? `Código ${vehiculoActual.codigo}` : null,
        `${vehiculoActual.marca} ${vehiculoActual.modelo}${vehiculoActual.anio ? ` ${vehiculoActual.anio}` : ""}`,
        vehiculoActual.placa ? `Placa ${vehiculoActual.placa}` : null,
        vehiculoActual.chasis ? `Chasis ${vehiculoActual.chasis}` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "—";

  return (
    <Modal
      open={open}
      onClose={handleCancel}
      size="full"
      title={
        mantenimiento
          ? readOnly
            ? "Hoja de mantenimiento (solo lectura)"
            : "Editar hoja de mantenimiento"
          : "Hoja de control y reporte de mantenimiento"
      }
      description={
        vehiculoActual
          ? `${unidad}. ${
              readOnly
                ? "Consulta en modo solo lectura. Los campos están bloqueados para evitar cambios accidentales."
                : mantenimiento?.estado === "En proceso"
                  ? "Hoja en proceso: completa los resultados y usa Finalizar mantenimiento para cerrarla y liberar la unidad."
                  : mantenimiento
                    ? "Hoja finalizada. Puedes corregir los datos o imprimirla."
                    : "Registra el ingreso ahora; podrás completar los resultados y finalizar después."
            }`
          : undefined
      }
      footer={
        <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-3">
          <Button
            variant="outline"
            type="button"
            onClick={handleCancel}
            className="min-h-[44px] w-full px-5 py-2.5 text-sm font-semibold sm:w-auto"
          >
            {readOnly ? "Cerrar" : "Cancelar"}
          </Button>
          {!readOnly && !mantenimiento && (
            <Button
              type="submit"
              form={formId}
              loading={saving}
              onClick={() => {
                finalizeRef.current = false;
              }}
              className="min-h-[44px] w-full px-5 py-2.5 text-sm font-semibold sm:w-auto"
            >
              Guardar ingreso
            </Button>
          )}
          {!readOnly && mantenimiento?.estado === "En proceso" && (
            <Button
              variant="brand"
              type="submit"
              form={formId}
              loading={saving}
              onClick={() => {
                finalizeRef.current = true;
              }}
              className="min-h-[44px] w-full px-5 py-2.5 text-sm font-semibold sm:w-auto"
            >
              Finalizar mantenimiento
            </Button>
          )}
          {!readOnly && mantenimiento?.estado === "Finalizado" && (
            <Button
              type="submit"
              form={formId}
              loading={saving}
              onClick={() => {
                finalizeRef.current = false;
              }}
              className="min-h-[44px] w-full px-5 py-2.5 text-sm font-semibold sm:w-auto"
            >
              Guardar cambios
            </Button>
          )}
        </div>
      }
    >
      <form id={formId} onSubmit={handleSubmit} className="flex flex-col gap-5" aria-readonly={readOnly || undefined}>
        {!readOnly && <DraftBanner draft={draft} online={online} onDiscard={clear} />}
        <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-5 border-0 p-0">

        <Section
          number="1"
          title="Datos de identificación y encabezado"
          description="Unidad intervenida y datos administrativos del servicio."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              {puedeElegirUnidad ? (
                <>
                  <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                    Unidad / vehículo <span style={{ color: "var(--brand-600)" }}>*</span>
                  </label>
                  <select
                    value={vehiculoIdSel ?? ""}
                    onChange={(e) => { setVehiculoIdSel(e.target.value ? Number(e.target.value) : null); clearFieldError("vehiculo"); }}
                    aria-invalid={fieldErrors.vehiculo ? true : undefined}
                    className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
                    style={{ background: "var(--bg-input)", color: "var(--text-1)", border: fieldErrors.vehiculo ? "1px solid var(--brand-600)" : "1px solid var(--border)" }}
                  >
                    <option value="">Seleccionar unidad...</option>
                    {opcionesVehiculo.map((v) => (
                      <option key={v.vehiculoId} value={v.vehiculoId}>{formatUnidad(v)}</option>
                    ))}
                  </select>
                  {fieldErrors.vehiculo && (
                    <p className="mt-1 text-xs font-medium animate-slide-up" style={{ color: "var(--brand-600)" }}>{fieldErrors.vehiculo}</p>
                  )}
                </>
              ) : (
                <Input label="Unidad / vehículo" value={unidad} disabled readOnly />
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Fecha de registro <span style={{ color: "var(--brand-600)" }}>*</span>
              </label>
              <DateFilterInput value={form.fechaIngreso} onChange={(v) => { set("fechaIngreso", v); clearFieldError("fechaIngreso"); }} required error={fieldErrors.fechaIngreso ?? null} className="w-full" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Fecha de retorno
              </label>
              <DateFilterInput value={form.fechaRetorno} onChange={(v) => set("fechaRetorno", v)} className="w-full" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Tipo de mantenimiento
              </label>
              <select
                value={form.tipo}
                onChange={(e) => set("tipo", e.target.value as TipoMantenimiento)}
                className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
                style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
              >
                <option value="">Seleccionar tipo...</option>
                {!tiposMantenimiento.some((t) => t.nombre === form.tipo) && form.tipo && !esTipoRapido(form.tipo) && (
                  <option value={form.tipo}>{form.tipo}</option>
                )}
                {tiposMantenimiento.map((t) => (
                  <option key={t.id} value={t.nombre}>{t.nombre}</option>
                ))}
              </select>
            </div>
            <Input
              label="Taller"
              list="talleres-opciones"
              value={form.tallerNombre}
              onChange={(e) => set("tallerNombre", e.target.value)}
              placeholder="Selecciona o escribe un taller nuevo"
              hint="Si no existe, se registrará automáticamente."
              maxLength={120}
            />
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Kilometraje actual <span style={{ color: "var(--brand-600)" }}>*</span>
              </label>
              <Input type="number" value={form.kilometraje} error={fieldErrors.kilometraje} onChange={(e) => { set("kilometraje", e.target.value); clearFieldError("kilometraje"); }} />
            </div>
            <Input
              label="Costo (Q)"
              type="number"
              step="0.01"
              value={form.costo}
              onChange={(e) => set("costo", e.target.value)}
            />
            {!esRapido && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                  Kilometraje próximo servicio <span style={{ color: "var(--brand-600)" }}>*</span>
                </label>
                <Input type="number" value={form.kilometrajeProximoServicio} error={fieldErrors.kilometrajeProximoServicio} onChange={(e) => { set("kilometrajeProximoServicio", e.target.value); clearFieldError("kilometrajeProximoServicio"); }} />
              </div>
            )}
            {!esRapido && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                  Fecha siguiente mantenimiento
                </label>
                <DateFilterInput value={form.fechaSiguienteMantenimiento} onChange={(v) => set("fechaSiguienteMantenimiento", v)} className="w-full" />
              </div>
            )}
            {!esRapido && (
              <div>
                <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                  Tipo de aceite <span style={{ color: "var(--brand-600)" }}>*</span>
                </label>
                <Input value={form.tipoAceite} error={fieldErrors.tipoAceite} onChange={(e) => { set("tipoAceite", e.target.value); clearFieldError("tipoAceite"); }} placeholder="Ej. 15W-40" />
              </div>
            )}
            <div className="flex items-center gap-2 rounded-lg border px-3 py-2 sm:col-span-2 lg:col-span-4" style={{ borderColor: "var(--border)", background: "var(--bg-subtle)" }}>
              <span className="text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Estado de la hoja:
              </span>
              <span className="text-xs font-bold" style={{ color: mantenimiento?.estado === "Finalizado" ? "var(--success-600)" : "var(--warning-600)" }}>
                {mantenimiento?.estado ?? "En proceso"}
              </span>
              <span className="text-xs" style={{ color: "var(--text-2)" }}>
                Se marca como finalizada al usar el botón correspondiente.
              </span>
            </div>
          </div>
          <datalist id="talleres-opciones">
            {talleres.map((t) => (
              <option key={t.id} value={t.nombre} />
            ))}
          </datalist>
        </Section>
        

        {!esRapido && (
        <Section
          number="2"
          title="Reporte descriptivo por sistemas"
          description="Describe el estado, hallazgos, ruidos, fugas o trabajos realizados en cada componente."
        >
          <div className="flex flex-col gap-4">
            <div>
              <SubTitle>Pedales y controles</SubTitle>
              <div className="grid gap-3 sm:grid-cols-3">
                
                <TextAreaField
                  label="Clutch"
                  value={form.pedalesClutch}
                  onChange={(v) => set("pedalesClutch", v)}
                  placeholder="Recorrido, dureza, ruidos, fugas..."
                />
                <TextAreaField
                  label="Frenos"
                  value={form.pedalesFrenos}
                  onChange={(v) => set("pedalesFrenos", v)}
                  placeholder="Pedal, presión, fuga, pastillas..."
                />
                <TextAreaField
                  label="Acelerador"
                  value={form.pedalesAcelerador}
                  onChange={(v) => set("pedalesAcelerador", v)}
                  placeholder="Respuesta, cable, retorno..."
                />
              </div>
            </div>

            <div>
              <SubTitle>Fluidos y motor</SubTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextAreaField
                  label="Aceite de motor"
                  value={form.aceiteMotor}
                  onChange={(v) => set("aceiteMotor", v)}
                  placeholder="Nivel, color, fugas, cambio realizado..."
                />
                <TextAreaField
                  label="Nivel de refrigerante / radiador"
                  value={form.nivelRefrigerante}
                  onChange={(v) => set("nivelRefrigerante", v)}
                  placeholder="Nivel, fugas, estado del radiador..."
                />
                <TextAreaField
                  label="Volante / Sistema de Dirección"
                  value={form.sistemaDireccion}
                  onChange={(v) => set("sistemaDireccion", v)}
                  placeholder="Juego, ruidos, fuga de hidráulico..."
                />
              </div>
            </div>

            <div>
              <SubTitle>Accesorios de emergencia</SubTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextAreaField
                  label="Torreta de luces"
                  value={form.torretaLuces}
                  onChange={(v) => set("torretaLuces", v)}
                  placeholder="Funcionamiento, focos, cableado..."
                />
                <TextAreaField
                  label="Sirena / bocina"
                  value={form.sirenaBocina}
                  onChange={(v) => set("sirenaBocina", v)}
                  placeholder="Tonos, volumen, interruptores..."
                />
              </div>
            </div>
          </div>
        </Section>
        )}

        {!esRapido && (
        <Section
          number="3"
          title="Inspección estética y carrocería"
          description="Registra el estado y daños por lado, con espacio para observaciones."
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] table-fixed border-collapse text-sm">
              <thead>
                <tr style={{ color: "var(--text-3)" }}>
                  <th className="w-44 border-b px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide" style={{ borderColor: "var(--border)" }}>
                    Componente
                  </th>
                  <th className="border-b px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide" style={{ borderColor: "var(--border)" }}>
                    Lado izquierdo
                  </th>
                  <th className="border-b px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide" style={{ borderColor: "var(--border)" }}>
                    Lado derecho
                  </th>
                </tr>
              </thead>
              <tbody>
                <BodyRow
                  label="Espejos retrovisores"
                  left={form.espejoIzquierdo}
                  right={form.espejoDerecho}
                  onLeft={(v) => set("espejoIzquierdo", v)}
                  onRight={(v) => set("espejoDerecho", v)}
                />
                <BodyRow
                  label="Calaveras / luces traseras"
                  left={form.calaveraIzquierda}
                  right={form.calaveraDerecha}
                  onLeft={(v) => set("calaveraIzquierda", v)}
                  onRight={(v) => set("calaveraDerecha", v)}
                />
                <BodyRow
                  label="Faros delanteros"
                  left={form.faroIzquierdo}
                  right={form.faroDerecho}
                  onLeft={(v) => set("faroIzquierdo", v)}
                  onRight={(v) => set("faroDerecho", v)}
                />
              </tbody>
            </table>
          </div>
        </Section>
        )}

        {esRapido ? (
          <Section
            number="4"
            title="Detalle del trabajo realizado"
            description="Describe brevemente la intervención realizada (obligatorio)."
          >
            <TextAreaField
              label="Detalle del trabajo realizado *"
              value={form.descripcion}
              onChange={(v) => { set("descripcion", v); clearFieldError("descripcion"); }}
              placeholder="Ej. Cambio de llanta delantera derecha"
              rows={4}
              error={fieldErrors.descripcion}
            />
          </Section>
        ) : (
        <Section
          number="4"
          title="Bitácora de servicio y recomendaciones"
          description="Fallas detectadas, trabajos realizados, piezas a reemplazar y mantenimientos pendientes."
        >
          <div className="grid gap-3 lg:grid-cols-2">
            <TextAreaField
              label="Observaciones"
              value={form.descripcion}
              onChange={(v) => set("descripcion", v)}
              placeholder="Fallas detectadas, trabajos realizados, pruebas efectuadas..."
              rows={6}
            />
            <TextAreaField
              label="Recomendaciones"
              value={form.recomendaciones}
              onChange={(v) => set("recomendaciones", v)}
              placeholder="Piezas a reemplazar, mantenimientos pendientes, próximas revisiones..."
              rows={6}
            />
          </div>
        </Section>
        )}

        {!esRapido && (
        <Section
          number="5"
          title="Control de personal"
          description="Responsables del servicio y conformidad de la unidad."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Input
              label="Nombre piloto"
              value={form.pilotoPermanente}
              readOnly
            />
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Horario envío a mantenimiento
              </label>
              <Input
                type="time"
                value={form.turnoInicio}
                onChange={(e) => set("turnoInicio", e.target.value)}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Horario retorno del mantenimiento
              </label>
              <Input
                type="time"
                value={form.turnoFin}
                onChange={(e) => set("turnoFin", e.target.value)}
              />
            </div>
          </div>
        </Section>
        )}

        {error && (
          <p
            ref={errorRef}
            tabIndex={-1}
            role="alert"
            className="rounded-lg border px-3 py-2 text-xs font-medium outline-none"
            style={{ color: "var(--brand-600)", borderColor: "var(--red)", background: "var(--bg-input)" }}
          >
            {error}
          </p>
        )}
        </fieldset>
      </form>
    </Modal>
  );
}

function Section({
  number,
  title,
  description,
  children,
}: {
  number: string;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      className="rounded-2xl border p-4"
      style={{ borderColor: "var(--divider)", background: "var(--bg-card)" }}
    >
      <div className="mb-3">
        <p className="text-[11px] font-bold uppercase tracking-wide" style={{ color: "var(--brand-600)" }}>
          Sección {number}
        </p>
        <h3 className="text-sm font-extrabold" style={{ color: "var(--text-1)" }}>
          {title}
        </h3>
        {description && (
          <p className="mt-0.5 text-xs" style={{ color: "var(--text-3)" }}>
            {description}
          </p>
        )}
      </div>
      {children}
    </section>
  );
}

function SubTitle({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>
      {children}
    </p>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  placeholder,
  rows = 2,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  rows?: number;
  error?: string;
}) {
  const id = useId();
  return (
    <div className="w-full">
      <label htmlFor={id} className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
        {label}
      </label>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        className={`w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium${error ? " field-error-shake" : ""}`}
        style={{
          background: "var(--bg-input)",
          color: "var(--text-1)",
          border: error ? "1px solid var(--brand-600)" : "1px solid var(--border)",
        }}
      />
      {error && (
        <p className="mt-1 text-xs font-medium animate-slide-up" style={{ color: "var(--brand-600)" }}>{error}</p>
      )}
    </div>
  );
}

function CellTextArea({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={2}
      aria-label={label}
      placeholder="Estado / daños / observaciones"
      className="w-full rounded-lg px-2.5 py-2 text-xs outline-none focus-ring-premium"
      style={{
        background: "var(--bg-input)",
        color: "var(--text-1)",
        border: "1px solid var(--border)",
      }}
    />
  );
}

function BodyRow({
  label,
  left,
  right,
  onLeft,
  onRight,
}: {
  label: string;
  left: string;
  right: string;
  onLeft: (v: string) => void;
  onRight: (v: string) => void;
}) {
  return (
    <tr>
      <td className="border-b px-2 py-2 align-top text-xs font-semibold" style={{ borderColor: "var(--divider)", color: "var(--text-1)" }}>
        {label}
      </td>
      <td className="border-b px-2 py-2 align-top" style={{ borderColor: "var(--divider)" }}>
        <CellTextArea label={`${label} - lado izquierdo`} value={left} onChange={onLeft} />
      </td>
      <td className="border-b px-2 py-2 align-top" style={{ borderColor: "var(--divider)" }}>
        <CellTextArea label={`${label} - lado derecho`} value={right} onChange={onRight} />
      </td>
    </tr>
  );
}
