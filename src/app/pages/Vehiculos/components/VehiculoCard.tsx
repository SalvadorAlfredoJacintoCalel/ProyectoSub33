import { Truck, Wrench } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { formatFechaCorta, formatMoneda } from "@/app/pages/Inventario/components/format";
import type { Vehiculo } from "@/types/vehiculos";
import { CARD_STYLE, estadoOperativoVariant, origenVariant, registroVariant } from "./vehiculoHelpers";

interface Props {
  vehiculo: Vehiculo;
  onSelect: () => void;
}

export function VehiculoCard({ vehiculo: v, onSelect }: Props) {
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const fechaAlerta = v.fechaSiguienteMantenimiento
    ? (() => {
        const d = new Date(v.fechaSiguienteMantenimiento);
        if (Number.isNaN(d.getTime())) return false;
        d.setHours(0, 0, 0, 0);
        const diff = (d.getTime() - hoy.getTime()) / 86400000;
        return diff <= 7;
      })()
    : false;
  const kmAlerta =
    v.kilometrajeProximoServicio != null && v.kilometraje >= v.kilometrajeProximoServicio - 500;
  const alerta = kmAlerta || fechaAlerta;

  const kmActual = v.kilometraje ?? 0;
  const kmProx = v.kilometrajeProximoServicio ?? null;
  const faltan = kmProx != null ? kmProx - kmActual : null;
  const tituloUnidad = v.noUnidad
    ? `Unidad ${v.noUnidad}`
    : v.codigo
      ? `#${v.codigo}`
      : v.placa
        ? `Placa ${v.placa}`
        : "Vehículo";
  const subtitulo = `${v.marca} ${v.modelo}${v.anio ? ` ${v.anio}` : ""}`;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="flex flex-col gap-3 rounded-2xl p-4 text-left transition-transform hover:-translate-y-0.5"
      style={{
        ...CARD_STYLE,
        border: alerta ? "1px solid var(--red)" : CARD_STYLE.border,
        boxShadow: alerta ? "0 0 0 3px rgba(193,29,29,0.15)" : CARD_STYLE.boxShadow,
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3">
          <div
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ background: "var(--brand-100)", color: "var(--brand-600)" }}
          >
            <Truck size={22} />
          </div>
          <div>
            <p className="text-sm font-extrabold" style={{ color: "var(--text-1)" }}>
              {tituloUnidad}
            </p>
            <p className="text-xs" style={{ color: "var(--text-2)" }}>
              {subtitulo}
            </p>
          </div>
        </div>
        <Badge variant={estadoOperativoVariant(v.estadoOperativo)} dot>
          {v.estadoOperativo}
        </Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs" style={{ color: "var(--text-2)" }}>
        <span>Placa: <strong style={{ color: "var(--text-1)" }}>{v.placa || "—"}</strong></span>
        <span>Tipo: <strong style={{ color: "var(--text-1)" }}>{v.tipoNombre || "Vehículo"}</strong></span>
        <span>Chasis: <strong style={{ color: "var(--text-1)" }}>{v.chasis || "—"}</strong></span>
        <span>Valor: <strong style={{ color: "var(--text-1)" }}>{formatMoneda(v.valorUnitario)}</strong></span>
      </div>

      <div
        className="rounded-xl px-3 py-2 text-xs"
        style={{
          background: alerta ? "rgba(193,29,29,0.06)" : "var(--bg-hover)",
          border: alerta ? "1px solid rgba(193,29,29,0.25)" : "1px solid var(--divider)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span style={{ color: "var(--text-2)" }}>Odómetro actual</span>
          <strong style={{ color: "var(--text-1)" }}>{kmActual.toLocaleString("es-GT")} km</strong>
        </div>
        {kmProx != null && (
          <>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span style={{ color: "var(--text-2)" }}>Próximo servicio</span>
              <strong style={{ color: "var(--text-1)" }}>{kmProx.toLocaleString("es-GT")} km</strong>
            </div>
            <div className="mt-1" style={{ color: alerta ? "var(--red)" : "var(--text-2)" }}>
              {faltan != null && faltan > 0
                ? `${kmActual.toLocaleString("es-GT")} / ${kmProx.toLocaleString("es-GT")} km — faltan ${faltan.toLocaleString("es-GT")} km`
                : faltan === 0
                  ? "Servicio debido en el kilometraje actual"
                  : `Servicio vencido por ${Math.abs(faltan ?? 0).toLocaleString("es-GT")} km`}
            </div>
          </>
        )}
        {v.fechaSiguienteMantenimiento && (
          <div className="mt-1" style={{ color: fechaAlerta ? "var(--red)" : "var(--text-2)" }}>
            Fecha próximo servicio: {formatFechaCorta(v.fechaSiguienteMantenimiento)}
          </div>
        )}
      </div>

      {alerta && (
        <div className="rounded-lg px-2 py-1.5 text-xs" style={{ background: "rgba(193,29,29,0.08)", color: "var(--red)" }}>
          {fechaAlerta
            ? `Mantenimiento programado: ${formatFechaCorta(v.fechaSiguienteMantenimiento)}`
            : `Próximo servicio: ${(v.kilometrajeProximoServicio ?? 0).toLocaleString("es-GT")} km`}
        </div>
      )}

      {v.estado === "Inactivo" && (
        <div className="rounded-lg px-2 py-1.5 text-xs" style={{ background: "var(--brand-100)", color: "var(--brand-700)" }}>
          Fecha de baja: <strong>{formatFechaCorta(v.fechaBaja)}</strong>
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={origenVariant(v.origen)}>{v.origen}</Badge>
          <Badge variant={registroVariant(v.estado)}>{v.estado}</Badge>
        </div>
        {v.mantenimientos && v.mantenimientos.length > 0 && (
          <span className="inline-flex items-center gap-1 text-xs" style={{ color: "var(--text-2)" }}>
            <Wrench size={12} />
            {v.mantenimientos.length}
          </span>
        )}
      </div>
    </button>
  );
}
