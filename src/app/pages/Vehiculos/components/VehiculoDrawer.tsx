import { useState } from "react";
import { Ban, CheckCircle2, Info, Pencil, Plus, Printer, RotateCcw, Ticket, Wrench } from "lucide-react";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { Drawer } from "@/app/components/ui/drawer";
import { Tabs, type TabItem } from "@/app/components/ui/tabs";
import { InfoField } from "@/app/pages/Inventario/components/InfoField";
import { formatFechaCorta, formatMoneda } from "@/app/pages/Inventario/components/format";
import { usePermisos } from "@/hooks/usePermisos";
import { useAuth } from "@/context/AuthContext";
import { estadoSolicitudActiva, useSolicitudesEdicion } from "@/services/solicitudEdicionService";
import { PrintDetailHost } from "@/app/components/print/PrintDetailHost";
import { usePrintDetail } from "@/app/components/print/usePrintDetail";
import type { EstadoOperativo, Vehiculo, VehiculoMantenimiento } from "@/types/vehiculos";
import {
  ESTADOS_OPERATIVOS,
  estadoOperativoVariant,
  origenVariant,
  registroVariant,
} from "./vehiculoHelpers";

interface Props {
  open: boolean;
  vehiculo: Vehiculo | null;
  onClose: () => void;
  onEdit: (v: Vehiculo) => void;
  onToggleEstado: (v: Vehiculo) => void;
  onCambioEstadoOperativo: (v: Vehiculo, estado: EstadoOperativo) => void;
  onAddMantenimiento: (v: Vehiculo) => void;
  onAsignarMantenimiento?: (v: Vehiculo) => void;
  onEditMantenimiento?: (m: VehiculoMantenimiento) => void;
  onFinalizarMantenimiento?: (v: Vehiculo, m: VehiculoMantenimiento) => void | Promise<void>;
  onSolicitarEdicion?: (v: Vehiculo) => void;
}

export function VehiculoDrawer({
  open,
  vehiculo,
  onClose,
  onEdit,
  onToggleEstado,
  onCambioEstadoOperativo,
  onAddMantenimiento,
  onAsignarMantenimiento,
  onEditMantenimiento,
  onFinalizarMantenimiento,
  onSolicitarEdicion,
}: Props) {
  const { vehiculos: permisosVehiculos, isAdmin } = usePermisos();
  const { solicitudes: solicitudesEdicion } = useSolicitudesEdicion();
  const estadoEdicion = vehiculo ? estadoSolicitudActiva(solicitudesEdicion, "vehiculos", vehiculo.vehiculoId) : null;
  const [activeTab, setActiveTab] = useState("info");
  const { user } = useAuth();
  const impresoPor = (user?.name || user?.username || "Usuario").trim();
  const printDetail = usePrintDetail({
    titulo: "Ficha de Vehículo",
    impresoPor,
    buildCampos: () =>
      vehiculo
        ? [
            { label: "Código interno", value: vehiculo.codigo || "—" },
            { label: "No. de unidad", value: vehiculo.noUnidad || "—" },
            { label: "Tipo", value: vehiculo.tipoNombre || "—" },
            { label: "Marca / Modelo", value: `${vehiculo.marca} ${vehiculo.modelo}` },
            { label: "Año", value: vehiculo.anio != null ? String(vehiculo.anio) : "—" },
            { label: "Color", value: vehiculo.color || "—" },
            { label: "Placa", value: vehiculo.placa || "—" },
            { label: "Chasis", value: vehiculo.chasis || "—" },
            { label: "No. de motor", value: vehiculo.motor || "S/M" },
            { label: "Combustible", value: vehiculo.combustible || "—" },
            { label: "Capacidad tanque", value: vehiculo.capacidadTanque != null ? `${vehiculo.capacidadTanque} gal` : "—" },
            { label: "Kilometraje", value: `${vehiculo.kilometraje.toLocaleString("es-GT")} km` },
            { label: "Condición de llantas", value: vehiculo.condicionLlantas || "—" },
            { label: "Volante / Dirección", value: vehiculo.volanteDireccion || "—" },
            { label: "Estado operativo", value: vehiculo.estadoOperativo },
            { label: "Origen", value: vehiculo.origen },
            { label: "Valor unitario", value: formatMoneda(vehiculo.valorUnitario) },
            { label: "Ubicación", value: vehiculo.ubicacion || "—" },
            { label: "Donante", value: vehiculo.donante || "—" },
            { label: "No. recibo", value: vehiculo.noReciboDonacion || "—" },
            { label: "Registrado", value: formatFechaCorta(vehiculo.createdAt) },
            { label: "Estado", value: vehiculo.estado },
          ]
        : [],
  });
  if (!vehiculo) return null;
  const v = vehiculo;
  const mantenimientoEnProceso = v.mantenimientos?.some((m) => m.estado === "En proceso") ?? false;

  const tituloUnidad = v.noUnidad
    ? `Unidad ${v.noUnidad}`
    : v.codigo
      ? `#${v.codigo}`
      : v.placa
        ? `Placa ${v.placa}`
        : "Vehículo";
  const subtituloUnidad = `${v.marca} ${v.modelo}${v.anio ? ` ${v.anio}` : ""}`;
  const kmActual = v.kilometraje ?? 0;
  const kmProx = v.kilometrajeProximoServicio ?? null;
  const faltanServicio = kmProx != null ? kmProx - kmActual : null;

  const infoContent = (
    <div className="flex flex-col gap-6">
      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          Identificación
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InfoField label="Código interno" value={v.codigo || "—"} />
          <InfoField label="No. de unidad" value={v.noUnidad || "—"} />
          <InfoField label="Tipo" value={v.tipoNombre || "—"} />
          <InfoField label="Placa" value={v.placa || "—"} />
          <InfoField label="Chasis" value={v.chasis || "—"} />
          <InfoField label="No. de motor" value={v.motor || "S/M"} />
          <InfoField label="Color" value={v.color || "—"} />
          <InfoField label="Combustible" value={v.combustible || "—"} />
          <InfoField label="Capacidad tanque" value={v.capacidadTanque != null ? `${v.capacidadTanque} gal` : "—"} />
          <InfoField label="Kilometraje" value={`${v.kilometraje.toLocaleString("es-GT")} km`} />
          <InfoField label="Condición de llantas" value={v.condicionLlantas || "—"} />
          <InfoField label="Volante / Sistema de Dirección" value={v.volanteDireccion || "—"} />
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          Odómetro y mantenimiento
        </h3>
        <div
          className="grid grid-cols-1 gap-4 rounded-xl p-3 sm:grid-cols-2"
          style={{ background: "var(--bg-hover)", border: "1px solid var(--divider)" }}
        >
          <InfoField label="Kilometraje actual (odómetro)" value={<strong>{kmActual.toLocaleString("es-GT")} km</strong>} />
          <InfoField
            label="Próximo servicio (km)"
            value={kmProx != null ? `${kmProx.toLocaleString("es-GT")} km` : "—"}
          />
          <InfoField
            label="Falta para el servicio"
            value={
              faltanServicio == null
                ? "—"
                : faltanServicio > 0
                  ? `${faltanServicio.toLocaleString("es-GT")} km`
                  : faltanServicio === 0
                    ? "Debido ahora"
                    : `Vencido por ${Math.abs(faltanServicio).toLocaleString("es-GT")} km`
            }
          />
          <InfoField
            label="Fecha próximo servicio"
            value={v.fechaSiguienteMantenimiento ? formatFechaCorta(v.fechaSiguienteMantenimiento) : "—"}
          />
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          Valor e inventario
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InfoField label="Valor unitario" value={<strong>{formatMoneda(v.valorUnitario)}</strong>} />
          <InfoField label="Ubicación" value={v.ubicacion || "—"} />
          <InfoField label="Origen" value={v.origen} />
          <InfoField label="Adquisición vinculada" value={v.donacionId ? `#${v.donacionId}` : "—"} />
          <InfoField label="Donante" value={v.donante || "—"} />
          <InfoField label="No. recibo" value={v.noReciboDonacion || "—"} />
          <InfoField label="Ítem de inventario" value={v.itemId ? `#${v.itemId}` : "—"} />
          <InfoField label="Registrado" value={formatFechaCorta(v.createdAt)} />
          {v.estado === "Inactivo" && (
            <InfoField label="Fecha de baja" value={formatFechaCorta(v.fechaBaja)} />
          )}
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          Estado operativo
        </h3>
        <div className="flex flex-wrap gap-2">
          {ESTADOS_OPERATIVOS.map((estado) => {
            const actual = v.estadoOperativo === estado;
            const bloqueado = mantenimientoEnProceso && estado !== "Mantenimiento";
            return (
              <button
                key={estado}
                type="button"
                onClick={() => {
                  if (!actual && !bloqueado) onCambioEstadoOperativo(v, estado);
                }}
                disabled={bloqueado}
                aria-pressed={actual}
                className="rounded-xl border px-3 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45"
                style={{
                  background: actual ? "var(--brand-600)" : "var(--bg-hover)",
                  borderColor: actual ? "var(--brand-600)" : "var(--border)",
                  color: actual ? "#fff" : "var(--text-1)",
                }}
                title={bloqueado ? "Hay un mantenimiento en proceso" : `Cambiar a ${estado}`}
              >
                {estado}
              </button>
            );
          })}
        </div>
        {mantenimientoEnProceso && (
          <p className="mt-2 text-xs" style={{ color: "var(--warning-600)" }}>
            Hay un mantenimiento en proceso; finalízalo antes de cambiar el estado operativo.
          </p>
        )}
      </section>
    </div>
  );

  const mantenimientosContent = (
    <section>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          Mantenimientos ({v.mantenimientos?.length ?? 0})
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && onAsignarMantenimiento && (
            <Button size="sm" variant="outline" onClick={() => onAsignarMantenimiento(v)}>
              <Wrench size={14} />
              Asignar
            </Button>
          )}
          {permisosVehiculos.mantenimientos && (
            <Button size="sm" variant="brand-outline" onClick={() => onAddMantenimiento(v)}>
              <Plus size={14} />
              Registrar
            </Button>
          )}
        </div>
      </div>
      {(v.mantenimientos?.length ?? 0) === 0 ? (
        <div
          className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-5 text-center"
          style={{ borderColor: "var(--border)" }}
        >
          <p className="text-sm" style={{ color: "var(--text-3)" }}>
            Sin mantenimientos registrados.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {isAdmin && onAsignarMantenimiento && (
              <Button size="sm" variant="outline" onClick={() => onAsignarMantenimiento(v)}>
                <Wrench size={14} />
                Asignar mantenimiento
              </Button>
            )}
            {permisosVehiculos.mantenimientos && (
              <Button size="sm" variant="brand-outline" onClick={() => onAddMantenimiento(v)}>
                <Plus size={14} />
                Registrar mantenimiento
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {v.mantenimientos!.map((m) => (
            <div
              key={m.mantenimientoId}
              className="rounded-xl px-3 py-2.5"
              style={{ background: "var(--bg-hover)" }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                    {m.tipo} · {m.tallerNombre || "Taller no especificado"}
                  </span>
                  <div className="mt-1 flex flex-wrap gap-x-4 text-xs" style={{ color: "var(--text-2)" }}>
                    <span>Ingreso: {formatFechaCorta(m.fechaIngreso)}</span>
                    <span>Salida: {formatFechaCorta(m.fechaRetorno)}</span>
                    <span>Costo: {formatMoneda(m.costo)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-1">
                  <Badge variant={m.estado === "Finalizado" ? "success" : "warning"}>{m.estado}</Badge>
                  {m.estado === "En proceso" && onFinalizarMantenimiento && (
                    <Button
                      size="sm"
                      variant="brand"
                      onClick={() => void onFinalizarMantenimiento(v, m)}
                      title="Finalizar mantenimiento y liberar la unidad"
                    >
                      <CheckCircle2 size={14} />
                      Finalizar
                    </Button>
                  )}
                  {isAdmin && onEditMantenimiento && (
                    <button
                      type="button"
                      onClick={() => onEditMantenimiento(m)}
                      className="rounded-lg p-1.5"
                      style={{ color: "var(--text-2)" }}
                      title="Editar mantenimiento"
                    >
                      <Pencil size={14} />
                    </button>
                  )}
                </div>
              </div>
              {(m.combustibleEntrada || m.combustibleSalida) && (
                <p className="mt-1 text-xs" style={{ color: "var(--text-2)" }}>
                  Combustible: {m.combustibleEntrada || "—"} → {m.combustibleSalida || "—"}
                </p>
              )}
              {(m.pilotoPermanente || m.pilotoVoluntario || m.jefeServicio) && (
                <p className="mt-1 text-xs" style={{ color: "var(--text-2)" }}>
                  Personal: {[m.pilotoPermanente, m.pilotoVoluntario, m.jefeServicio].filter(Boolean).join(" · ")}
                </p>
              )}
              {m.descripcion && (
                <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--text-2)" }}>
                  Observaciones: {m.descripcion}
                </p>
              )}
              {m.recomendaciones && (
                <p className="mt-1 line-clamp-2 text-xs" style={{ color: "var(--text-3)" }}>
                  Recomendaciones: {m.recomendaciones}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const cuponesContent = (
    <section>
      <h3 className="mb-3 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        Cupones recientes ({v.cupones?.length ?? 0})
      </h3>
      {(v.cupones?.length ?? 0) === 0 ? (
        <p className="text-sm" style={{ color: "var(--text-3)" }}>
          Sin cupones registrados.
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          {v.cupones!.slice(0, 6).map((c) => (
            <div
              key={c.registroId}
              className="flex items-center justify-between gap-2 rounded-xl px-3 py-2"
              style={{ background: "var(--bg-hover)" }}
            >
              <div>
                <p className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                  {c.responsable}
                </p>
                <p className="text-xs" style={{ color: "var(--text-2)" }}>
                  {formatFechaCorta(c.fecha)} · {c.gasolineraNombre || "Gasolinera no especificada"} · del {c.cuponDel} al {c.cuponAl}
                </p>
              </div>
              <span className="text-sm font-bold" style={{ color: "var(--text-1)" }}>
                {formatMoneda(c.haber)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );

  const detailTabs: TabItem[] = [
    { id: "info", label: "Info", icon: <Info size={16} />, content: infoContent },
    { id: "mantenimientos", label: "Mantenimientos", icon: <Wrench size={16} />, content: mantenimientosContent },
    { id: "cupones", label: "Cupones", icon: <Ticket size={16} />, content: cuponesContent },
  ];

  return (
    <>
      <Drawer
        open={open}
        onClose={onClose}
        side="right"
        size="xl"
        title={tituloUnidad}
      subtitle={subtituloUnidad}
      icon={<Wrench size={18} />}
      statusBadge={
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={estadoOperativoVariant(v.estadoOperativo)} dot>
            {v.estadoOperativo}
          </Badge>
          <Badge variant={origenVariant(v.origen)}>{v.origen}</Badge>
          <Badge variant={registroVariant(v.estado)}>{v.estado}</Badge>
        </div>
      }
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => void printDetail.print()}>
            <Printer size={16} />
            Imprimir
          </Button>
          {activeTab === "info" && (estadoEdicion === "Pendiente" ? (
            <Button variant="outline" disabled>
              <Pencil size={16} />
              Solicitud enviada
            </Button>
          ) : (
            <Button
              variant={estadoEdicion === "Aprobada" && !isAdmin ? "brand" : "brand-outline"}
              onClick={() => (isAdmin || estadoEdicion === "Aprobada" ? onEdit(v) : onSolicitarEdicion?.(v))}
              style={estadoEdicion === "Aprobada" && !isAdmin ? { background: "var(--success-600)" } : undefined}
            >
              <Pencil size={16} />
              {isAdmin || estadoEdicion === "Aprobada" ? "Editar ficha" : "Solicitar edición"}
            </Button>
          ))}
          {permisosVehiculos.crud && (
            <Button variant={v.estado === "Activo" ? "destructive" : "brand"} onClick={() => onToggleEstado(v)}>
              {v.estado === "Activo" ? (
                <>
                  <Ban size={16} />
                  Dar de baja
                </>
              ) : (
                <>
                  <RotateCcw size={16} />
                  Reactivar
                </>
              )}
            </Button>
          )}
        </div>
      }
    >
      <div className="lg:p-5">
        <Tabs variant="glass" tabs={detailTabs} value={activeTab} onChange={setActiveTab} />
      </div>
      </Drawer>

      <PrintDetailHost
        titulo={printDetail.titulo}
        impresoPor={printDetail.impresoPor}
        state={printDetail.state}
      />
    </>
  );
}
