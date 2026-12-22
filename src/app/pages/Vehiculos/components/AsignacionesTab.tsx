import { useCallback, useEffect, useState } from "react";
import { ClipboardList, Eye, Printer, RefreshCw, Send, Trash2, Wrench } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { DataTable, type DataTableColumn } from "@/app/components/ui/data-table";
import { useDataChanged } from "@/hooks/useDataChanged";
import { usePermisos } from "@/hooks/usePermisos";
import { vehiculosService } from "@/services/vehiculosService";
import { formatFechaCorta } from "@/app/pages/Inventario/components/format";
import type { AsignacionMantenimiento, EstadoAsignacion } from "@/types/vehiculos";

interface Props {
  onVerMantenimiento: (asignacion: AsignacionMantenimiento) => void;
  onRegistrar: (asignacion: AsignacionMantenimiento) => void;
  onReenviar: (asignacion: AsignacionMantenimiento) => void;
  onEliminar: (asignacion: AsignacionMantenimiento) => void;
  onVerDetalle: (asignacion: AsignacionMantenimiento) => void;
  onImprimir: (asignacion: AsignacionMantenimiento) => void;
}

const ESTADO_COLOR: Record<EstadoAsignacion, { fg: string; bg: string }> = {
  Realizado: { fg: "var(--success-600)", bg: "var(--success-100)" },
  "No lo realizó": { fg: "var(--danger-600)", bg: "var(--brand-100)" },
  Aceptada: { fg: "var(--warning-600)", bg: "var(--warning-100)" },
  "Pendiente de aceptar": { fg: "var(--brand-600)", bg: "var(--brand-100)" },
};

function hora(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("es-GT", { hour: "2-digit", minute: "2-digit" });
}

export function AsignacionesTab({
  onVerMantenimiento,
  onRegistrar,
  onReenviar,
  onEliminar,
  onVerDetalle,
  onImprimir,
}: Props) {
  const { isAdmin } = usePermisos();
  const [items, setItems] = useState<AsignacionMantenimiento[]>([]);
  const [loading, setLoading] = useState(false);

  const recargar = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await vehiculosService.getAsignaciones());
    } catch {
      // Conservar la lista previa ante fallos de red.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  useDataChanged("vehiculos", () => {
    void recargar();
  });

  if (!isAdmin) return null;

  const columns: DataTableColumn<AsignacionMantenimiento>[] = [
    {
      key: "unidad",
      header: "Unidad",
      cell: (a) => (
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontWeight: 700, color: "var(--text-1)" }}>{a.unidad}</span>
          <span style={{ fontSize: 12, color: "var(--text-3)" }}>
            {[a.marca, a.modelo].filter(Boolean).join(" ") || "—"}
          </span>
        </div>
      ),
    },
    {
      key: "pilotoNombre",
      header: "Usuario",
      cell: (a) => a.pilotoNombre || "—",
    },
    {
      key: "fechaProgramada",
      header: "Fecha programada",
      cell: (a) => formatFechaCorta(a.fechaProgramada),
      className: "whitespace-nowrap",
    },
    {
      key: "aceptada",
      header: "¿Aceptó?",
      cell: (a) =>
        a.aceptada && a.aceptadaEn ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontWeight: 700, color: "var(--success-600)" }}>Sí</span>
            <span style={{ fontSize: 12, color: "var(--text-3)" }}>{hora(a.aceptadaEn)}</span>
          </div>
        ) : (
          <span style={{ color: "var(--text-3)" }}>No</span>
        ),
    },
    {
      key: "estado",
      header: "Estado",
      cell: (a) => {
        const c = ESTADO_COLOR[a.estado] ?? ESTADO_COLOR["Pendiente de aceptar"];
        return (
          <span
            style={{
              color: c.fg,
              background: c.bg,
              padding: "2px 10px",
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              whiteSpace: "nowrap",
            }}
          >
            {a.estado}
          </span>
        );
      },
    },
    {
      key: "acciones",
      header: "Acciones",
      cell: (a) => (
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => onVerDetalle(a)}>
            <Eye size={14} />
            Ver detalle
          </Button>
          <Button size="sm" variant="outline" onClick={() => onImprimir(a)}>
            <Printer size={14} />
            Imprimir
          </Button>
          {a.mantenimientoId ? (
            <Button size="sm" variant="outline" onClick={() => onVerMantenimiento(a)}>
              Ver hoja
            </Button>
          ) : isAdmin ? (
            <>
              <Button size="sm" variant="brand-outline" onClick={() => onRegistrar(a)}>
                <Wrench size={14} />
                Registrar
              </Button>
              <Button size="sm" variant="outline" onClick={() => onReenviar(a)}>
                <Send size={14} />
                Reenviar
              </Button>
            </>
          ) : null}
          {isAdmin && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => onEliminar(a)}
              style={{ color: "var(--danger-600)", borderColor: "var(--danger-600)" }}
            >
              <Trash2 size={14} />
              Eliminar
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm" style={{ color: "var(--text-2)" }}>
          Control de tareas asignadas a pilotos para llevar unidades a servicio.
        </p>
        <Button variant="outline" size="sm" onClick={() => void recargar()}>
          <RefreshCw size={14} />
          Actualizar
        </Button>
      </div>
      <DataTable
        columns={columns}
        data={items}
        getRowKey={(a) => a.asignacionId}
        loading={loading}
        emptyIcon={ClipboardList}
        emptyTitle="Sin asignaciones"
        emptyDescription="Usa «Asignar unidad a servicio» para crear la primera tarea."
      />
    </div>
  );
}
