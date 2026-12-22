import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { focusFirstInvalidFieldSoon } from "@/app/components/ui/fieldError";
import { getErrorMessage } from "@/services/errors/errorMessage";
import {
  getUsuarios,
  getCatalogo,
  type UsuarioConfig,
  type CatalogoItem,
} from "@/services/configuracionService";
import type { AsignarMantenimiento, Vehiculo } from "@/types/vehiculos";

interface Props {
  open: boolean;
  vehiculos: Vehiculo[];
  vehiculoInicial?: Vehiculo | null;
  tipoInicial?: string | null;
  onClose: () => void;
  onSubmit: (data: AsignarMantenimiento) => Promise<void>;
}

function etiquetaUnidad(v: Vehiculo): string {
  const base = `${v.marca} ${v.modelo}`;
  if (v.noUnidad) return `Unidad ${v.noUnidad} · ${base}`;
  if (v.placa) return `Placa ${v.placa} · ${base}`;
  if (v.codigo) return `#${v.codigo} · ${base}`;
  return base;
}

const TIPO_MANTENIMIENTO_RAPIDO = "Mantenimiento rápido";

function normalizarTipo(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function esTipoRapido(valor?: string | null): boolean {
  return normalizarTipo(valor ?? "").includes("rapido");
}

function deduplicarTipos(items: CatalogoItem[]): string[] {
  const vistos = new Set<string>();
  const resultado: string[] = [];

  for (const item of items) {
    const nombre = item.nombre?.trim();
    if (!nombre) continue;

    const clave = normalizarTipo(nombre);
    if (vistos.has(clave)) continue;

    vistos.add(clave);
    resultado.push(nombre);
  }

  return resultado;
}

export function AsignarMantenimientoModal({ open, vehiculos, vehiculoInicial, tipoInicial, onClose, onSubmit }: Props) {
  const [usuarios, setUsuarios] = useState<UsuarioConfig[]>([]);
  const [tipos, setTipos] = useState<string[]>([]);

  const [vehiculoId, setVehiculoId] = useState("");
  const [pilotoUsuarioId, setPilotoUsuarioId] = useState("");
  const [tipo, setTipo] = useState("");
  const [fechaProgramada, setFechaProgramada] = useState("");
  const [observacion, setObservacion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setVehiculoId(vehiculoInicial ? String(vehiculoInicial.vehiculoId) : "");
    setPilotoUsuarioId("");
    setTipo("");
    setTipos([]);
    setFechaProgramada("");
    setObservacion("");
    setError(null);
    setErrors({});

    const inicial = tipoInicial?.trim() ?? "";
    const inicialEsRapido = esTipoRapido(inicial);

    getUsuarios()
      .then((lista) => setUsuarios(lista.filter((u) => u.estado)))
      .catch(() => setUsuarios([]));

    getCatalogo("tipos-mantenimiento")
      .then((lista: CatalogoItem[]) => {
        const catalogo = deduplicarTipos(lista);
        if (!catalogo.some((t) => esTipoRapido(t))) {
          catalogo.push(TIPO_MANTENIMIENTO_RAPIDO);
        }
        setTipos(catalogo);
        if (!inicial) return;
        const encontrado = inicialEsRapido
          ? catalogo.find((t) => esTipoRapido(t))
          : catalogo.find((t) => normalizarTipo(t) === normalizarTipo(inicial));
        if (encontrado) setTipo(encontrado);
      })
      .catch(() => {
        if (inicialEsRapido) {
          setTipos([TIPO_MANTENIMIENTO_RAPIDO]);
          setTipo(TIPO_MANTENIMIENTO_RAPIDO);
        } else {
          setTipos([]);
        }
      });
  }, [open, vehiculoInicial, tipoInicial]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!vehiculoId) nextErrors.vehiculoId = "Selecciona la unidad que se llevará a servicio.";
    if (!pilotoUsuarioId) nextErrors.pilotoUsuarioId = "Selecciona el usuario que llevará la unidad.";
    if (!tipo.trim()) nextErrors.tipo = "Selecciona el tipo de servicio.";
    if (!fechaProgramada) nextErrors.fechaProgramada = "Indica la fecha programada.";
    if (!observacion.trim()) nextErrors.observacion = "Agrega instrucciones u observaciones.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError("Completa los campos obligatorios marcados.");
      focusFirstInvalidFieldSoon();
      return;
    }
    setGuardando(true);
    setError(null);
    try {
      await onSubmit({
        vehiculoId: Number(vehiculoId),
        pilotoUsuarioId,
        tipo: tipo.trim() || "Mantenimiento",
        fechaProgramada: fechaProgramada || null,
        observacion: observacion.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "No se pudo asignar el servicio."));
    } finally {
      setGuardando(false);
    }
  }

  const unidadesActivas = vehiculos.filter((v) => v.estado === "Activo");

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Asignar unidad a servicio"
      description="Notifica al usuario elegido para que lleve la unidad a servicio / taller."
      icon={<Wrench size={22} />}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" form="asignar-mantenimiento-form" variant="brand" disabled={guardando}>
            {guardando ? "Asignando…" : "Asignar y notificar"}
          </Button>
        </>
      }
    >
      <form id="asignar-mantenimiento-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Unidad / Vehículo <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <select
            value={vehiculoId}
            onChange={(e) => { setVehiculoId(e.target.value); setErrors((p) => ({ ...p, vehiculoId: "" })); }}
            aria-invalid={errors.vehiculoId ? true : undefined}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.vehiculoId ? "1px solid var(--red)" : "1px solid var(--border)" }}
          >
            <option value="">Selecciona una unidad</option>
            {unidadesActivas.map((v) => (
              <option key={v.vehiculoId} value={v.vehiculoId}>
                {etiquetaUnidad(v)}
              </option>
            ))}
          </select>
          {errors.vehiculoId && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.vehiculoId}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Usuario / Piloto asignado <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <select
            value={pilotoUsuarioId}
            onChange={(e) => { setPilotoUsuarioId(e.target.value); setErrors((p) => ({ ...p, pilotoUsuarioId: "" })); }}
            aria-invalid={errors.pilotoUsuarioId ? true : undefined}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.pilotoUsuarioId ? "1px solid var(--red)" : "1px solid var(--border)" }}
          >
            <option value="">Selecciona un usuario</option>
            {usuarios.map((u) => (
              <option key={u.usuarioId} value={u.usuarioId}>
                {u.nombreCompleto}
              </option>
            ))}
          </select>
          {errors.pilotoUsuarioId && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.pilotoUsuarioId}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Tipo de servicio <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <select
            value={tipo}
            onChange={(e) => { setTipo(e.target.value); setErrors((p) => ({ ...p, tipo: "" })); }}
            aria-invalid={errors.tipo ? true : undefined}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.tipo ? "1px solid var(--red)" : "1px solid var(--border)" }}
          >
            <option value="">Selecciona el tipo</option>
            {tipos.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          {errors.tipo && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.tipo}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Fecha programada <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <DateFilterInput
            value={fechaProgramada}
            onChange={(v) => { setFechaProgramada(v); setErrors((p) => ({ ...p, fechaProgramada: "" })); }}
            error={errors.fechaProgramada}
            className="w-full"
          />
          {errors.fechaProgramada && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.fechaProgramada}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Instrucciones / Observaciones <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <textarea
            value={observacion}
            onChange={(e) => { setObservacion(e.target.value); setErrors((p) => ({ ...p, observacion: "" })); }}
            rows={3}
            placeholder="Ej. Llevar a taller SLT a las 8:00 AM"
            aria-invalid={errors.observacion ? true : undefined}
            className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.observacion ? "1px solid var(--red)" : "1px solid var(--border)" }}
          />
          {errors.observacion && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.observacion}</p>}
        </div>

        {error && (
          <p className="text-sm" style={{ color: "var(--danger-600)" }}>
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}
