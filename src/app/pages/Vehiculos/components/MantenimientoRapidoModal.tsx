import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { getCatalogo, type CatalogoItem } from "@/services/configuracionService";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";
import type { Vehiculo, VehiculoMantenimientoCreate } from "@/types/vehiculos";

interface Props {
  open: boolean;
  vehiculo: Vehiculo | null;
  onClose: () => void;
  onSubmit: (data: VehiculoMantenimientoCreate) => Promise<void>;
}

function etiquetaUnidad(v: Vehiculo): string {
  const base = `${v.marca} ${v.modelo}`.trim();
  if (v.noUnidad) return `Unidad ${v.noUnidad} · ${base}`;
  if (v.placa) return `Placa ${v.placa} · ${base}`;
  if (v.codigo) return `#${v.codigo} · ${base}`;
  return base;
}

export function MantenimientoRapidoModal({ open, vehiculo, onClose, onSubmit }: Props) {
  const [subtipos, setSubtipos] = useState<CatalogoItem[]>([]);
  const [fecha, setFecha] = useState(guatemalaTodayISO());
  const [subtipo, setSubtipo] = useState("");
  const [kilometraje, setKilometraje] = useState("");
  const [taller, setTaller] = useState("");
  const [costo, setCosto] = useState("0");
  const [descripcion, setDescripcion] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setFecha(guatemalaTodayISO());
    setSubtipo("");
    setTaller("");
    setCosto("0");
    setDescripcion("");
    setErrors({});
    setKilometraje(vehiculo?.kilometraje != null ? String(vehiculo.kilometraje) : "");
    getCatalogo("tipos-mantenimiento-rapido")
      .then((lista) => setSubtipos(lista))
      .catch(() => setSubtipos([]));
  }, [open, vehiculo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!vehiculo) next.vehiculo = "No se pudo determinar la unidad.";
    if (!fecha) next.fecha = "La fecha de realización es obligatoria.";
    if (!kilometraje.trim()) next.kilometraje = "El kilometraje actual es obligatorio.";
    if (!descripcion.trim()) next.descripcion = "Describe detalladamente el trabajo realizado.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setGuardando(true);
    try {
      await onSubmit({
        vehiculoId: vehiculo?.vehiculoId ?? null,
        tipo: "Mantenimiento rápido",
        fechaIngreso: fecha,
        fechaRetorno: fecha,
        kilometraje: Number(kilometraje) || null,
        descripcion: descripcion.trim(),
        costo: Number(costo) || 0,
        estado: "Finalizado",
        tipoAceite: null,
        kilometrajeProximoServicio: null,
      });
      onClose();
    } finally {
      setGuardando(false);
    }
  }

  const unitLabel = vehiculo ? etiquetaUnidad(vehiculo) : "—";

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="Mantenimiento rápido"
      description="Registro ágil de una intervención puntual en la unidad."
      icon={<Wrench size={22} />}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose} disabled={guardando}>
            Cancelar
          </Button>
          <Button type="submit" form="mant-rapido-form" variant="brand" disabled={guardando}>
            {guardando ? "Guardando…" : "Guardar mantenimiento"}
          </Button>
        </>
      }
    >
      <form id="mant-rapido-form" onSubmit={handleSubmit} className="flex flex-col gap-4">
        <Input label="Unidad / vehículo" value={unitLabel} disabled readOnly />

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Fecha de realización <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <DateFilterInput value={fecha} onChange={(v) => { setFecha(v); setErrors((p) => ({ ...p, fecha: "" })); }} className="w-full" />
          {errors.fecha && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.fecha}</p>}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Subtipo / Trabajo rápido
          </label>
          <select
            value={subtipo}
            onChange={(e) => setSubtipo(e.target.value)}
            className="w-full rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
          >
            <option value="">Selecciona el trabajo realizado…</option>
            {subtipos.map((t) => (
              <option key={t.id} value={t.nombre}>{t.nombre}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Kilometraje actual <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <Input type="number" value={kilometraje} onChange={(e) => { setKilometraje(e.target.value); setErrors((p) => ({ ...p, kilometraje: "" })); }} />
          {errors.kilometraje && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.kilometraje}</p>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="Taller / Lugar" value={taller} onChange={(e) => setTaller(e.target.value)} placeholder="Opcional" />
          <Input label="Costo (Q)" type="number" step="0.01" value={costo} onChange={(e) => setCosto(e.target.value)} />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Descripción detallada de lo realizado <span style={{ color: "var(--red)" }}>*</span>
          </label>
          <textarea
            value={descripcion}
            onChange={(e) => { setDescripcion(e.target.value); setErrors((p) => ({ ...p, descripcion: "" })); }}
            rows={4}
            placeholder="Ej. Cambio de llanta delantera derecha y ajuste de presión de las 4 llantas."
            className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none focus-ring-premium"
            style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.descripcion ? "1px solid var(--red)" : "1px solid var(--border)" }}
          />
          {errors.descripcion && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.descripcion}</p>}
        </div>
      </form>
    </Modal>
  );
}
