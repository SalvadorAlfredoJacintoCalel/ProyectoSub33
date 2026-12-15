import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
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

const TIPOS_FALLBACK = [
  "Servicio menor",
  "Servicio mayor",
  "Cambio de aceite",
  "Revisión mecánica",
  "Taller / Correctivo",
];

function etiquetaUnidad(v: Vehiculo): string {
  const base = `${v.marca} ${v.modelo}`;
  if (v.noUnidad) return `Unidad ${v.noUnidad} · ${base}`;
  if (v.placa) return `Placa ${v.placa} · ${base}`;
  if (v.codigo) return `#${v.codigo} · ${base}`;
  return base;
}

export function AsignarMantenimientoModal({ open, vehiculos, vehiculoInicial, tipoInicial, onClose, onSubmit }: Props) {
  const [usuarios, setUsuarios] = useState<UsuarioConfig[]>([]);
  const [tipos, setTipos] = useState<string[]>(TIPOS_FALLBACK);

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
    setTipo(tipoInicial ?? "");
    setFechaProgramada("");
    setObservacion("");
    setError(null);
    setErrors({});

    getUsuarios()
      .then((lista) => setUsuarios(lista.filter((u) => u.estado)))
      .catch(() => setUsuarios([]));

    getCatalogo("tipos-mantenimiento")
      .then((lista: CatalogoItem[]) => {
        if (lista.length > 0) setTipos(lista.map((t) => t.nombre));
        else setTipos(TIPOS_FALLBACK);
      })
      .catch(() => setTipos(TIPOS_FALLBACK));
  }, [open, vehiculoInicial, tipoInicial]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    if (!vehiculoId) nextErrors.vehiculoId = "Selecciona la unidad que se llevará a servicio.";
    if (!pilotoUsuarioId) nextErrors.pilotoUsuarioId = "Selecciona el usuario que llevará la unidad.";
    if (!tipo.trim()) nextErrors.tipo = "Selecciona el tipo de servicio.";
    if (!fechaProgramada) nextErrors.fechaProgramada = "Indica la fecha programada.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setError("Completa los campos obligatorios marcados.");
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
      setError(err instanceof Error ? err.message : "No se pudo asignar el servicio.");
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
            className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.tipo ? "1px solid var(--red)" : "1px solid var(--border)" }}
          >
            <option value="">Selecciona el tipo</option>
            {!tipos.includes(tipo) && tipo && (
              <option value={tipo}>{tipo}</option>
            )}
            {!tipos.some((t) => t.toLowerCase() === "mantenimiento rápido") && (
              <option value="Mantenimiento rápido">Mantenimiento rápido</option>
            )}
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
            className="w-full"
          />
          {errors.fechaProgramada && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.fechaProgramada}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Instrucciones / Observaciones
          </label>
          <textarea
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
            rows={3}
            placeholder="Ej. Llevar a taller SLT a las 8:00 AM"
            className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
          />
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
