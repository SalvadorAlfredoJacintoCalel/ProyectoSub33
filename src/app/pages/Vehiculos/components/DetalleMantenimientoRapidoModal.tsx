import { CheckCircle2, Pencil, Printer, Trash2, Wrench } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Modal } from "@/app/components/ui/modal";
import { formatFechaCorta, formatMoneda } from "@/app/pages/Inventario/components/format";
import type { Vehiculo, VehiculoMantenimiento } from "@/types/vehiculos";

interface Props {
  open: boolean;
  vehiculo: Vehiculo | null;
  mantenimiento: VehiculoMantenimiento | null;
  onClose: () => void;
  onImprimir?: () => void;
  onEditar?: () => void;
  onEliminar?: () => void;
  onFinalizar?: () => void;
  finalizando?: boolean;
}

function Campo({ label, value }: { label: string; value: string }) {
  return (
    <div
      className="rounded-xl border px-3 py-2"
      style={{ borderColor: "var(--divider)", background: "var(--bg-hover)" }}
    >
      <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        {label}
      </p>
      <p className="mt-1 text-sm font-medium break-words" style={{ color: "var(--text-1)" }}>
        {value || "—"}
      </p>
    </div>
  );
}

export function DetalleMantenimientoRapidoModal({
  open,
  vehiculo,
  mantenimiento,
  onClose,
  onImprimir,
  onEditar,
  onEliminar,
  onFinalizar,
  finalizando = false,
}: Props) {
  if (!mantenimiento) return null;

  const piloto = mantenimiento.pilotoVoluntario || mantenimiento.pilotoPermanente || "—";
  const tieneKilometraje = mantenimiento.kilometraje != null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      variant="glass"
      title="Mantenimiento rápido"
      description={`Mantenimiento M-${String(mantenimiento.mantenimientoId).padStart(4, "0")}${vehiculo?.noUnidad ? ` · Unidad ${vehiculo.noUnidad}` : ""}`}
      icon={<Wrench className="size-6" />}
      footer={
        <>
          <Button variant="outline" onClick={onImprimir} disabled={!onImprimir}>
            <Printer size={15} /> Imprimir
          </Button>
          {mantenimiento.estado === "En proceso" && onFinalizar && (
            <Button variant="brand" loading={finalizando} onClick={onFinalizar}>
              <CheckCircle2 size={15} /> Finalizar
            </Button>
          )}
          {onEditar && (
            <Button variant="brand-outline" onClick={onEditar}>
              <Pencil size={15} /> Editar
            </Button>
          )}
          {onEliminar && (
            <Button variant="brand-outline" onClick={onEliminar}>
              <Trash2 size={15} /> Eliminar
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={mantenimiento.estado === "Finalizado" ? "success" : "warning"}>
            {mantenimiento.estado}
          </Badge>
          <span className="text-xs" style={{ color: "var(--text-3)" }}>
            {mantenimiento.tipo}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Campo label="Fecha" value={formatFechaCorta(mantenimiento.fechaIngreso)} />
          <Campo label="Costo" value={formatMoneda(mantenimiento.costo)} />
          {tieneKilometraje && (
            <Campo
              label="Kilometraje"
              value={`${mantenimiento.kilometraje!.toLocaleString("es-GT")} km`}
            />
          )}
          <Campo label="Piloto que registró" value={piloto} />
        </div>

        <div>
          <p className="mb-1 text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
            Descripción
          </p>
          <div
            className="rounded-xl border px-3 py-2.5 text-sm whitespace-pre-wrap break-words"
            style={{ borderColor: "var(--divider)", background: "var(--bg-card)", color: "var(--text-1)" }}
          >
            {mantenimiento.descripcion || "—"}
          </div>
        </div>
      </div>
    </Modal>
  );
}
