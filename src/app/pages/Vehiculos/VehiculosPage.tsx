import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Ban,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Fuel,
  Gift,
  History,
  Plus,
  Printer,
  Search,
  Ticket,
  Truck,
  Wallet,
  Wrench,
} from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { EmptyState } from "@/app/components/ui/empty-state";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Tabs, type TabItem } from "@/app/components/ui/tabs";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { SelectField } from "@/app/pages/Inventario/components/SelectField";
import { formatMoneda } from "@/app/pages/Inventario/components/format";
import { useVehiculos } from "@/hooks/useVehiculos";
import { useDataChanged } from "@/hooks/useDataChanged";
import { consumeDraftOpenRequest, subscribeOpenDraft, requestOpenDraft } from "@/services/drafts/draftOpenRequest";
import { usePermisos } from "@/hooks/usePermisos";
import { useAuth } from "@/context/AuthContext";
import { vehiculosService } from "@/services/vehiculosService";
import { PrintSheetHost } from "@/app/components/print/PrintSheetHost";
import { usePrintList } from "@/app/components/print/usePrintList";
import type {
  AsignacionMantenimiento,
  AsignarMantenimiento,
  EstadoOperativo,
  Vehiculo,
  VehiculoCreate,
  VehiculoFiltros,
  VehiculoMantenimiento,
  VehiculoMantenimientoCreate,
} from "@/types/vehiculos";
import { CuponesTab } from "./CuponesTab";
import { MantenimientoTab } from "./components/MantenimientoTab";
import { VehiculoFormModal } from "./components/VehiculoFormModal";
import { VehiculoDrawer } from "./components/VehiculoDrawer";
import { VehiculoCard } from "./components/VehiculoCard";
import { MantenimientoModal } from "./components/MantenimientoModal";
import { SolicitarEdicionModal } from "@/app/components/SolicitarEdicionModal";
import { estadoSolicitudActiva, solicitudEdicionService, useSolicitudesEdicion } from "@/services/solicitudEdicionService";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import { AsignarMantenimientoModal } from "./components/AsignarMantenimientoModal";
import { MantenimientoPrintModal } from "./components/MantenimientoPrintModal";
import { AceptarAsignacionModal } from "./components/AceptarAsignacionModal";
import { MantenimientoRapidoModal } from "./components/MantenimientoRapidoModal";
import { AsignacionesTab } from "./components/AsignacionesTab";
import { DetalleAsignacionModal } from "./components/DetalleAsignacionModal";
import { AsignacionPrintModal } from "./components/AsignacionPrintModal";
import { FiltroEliminados } from "@/app/components/ui/FiltroEliminados";
import { CARD_STYLE, ESTADOS_OPERATIVOS } from "./components/vehiculoHelpers";

type KpiFiltro = "unidades" | "operativas" | "mantenimiento" | "donados" | "bajas" | "valor";

function normalizarTipo(valor?: string | null): string {
  return (valor ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

function esMantenimientoRapido(...tipos: Array<string | null | undefined>): boolean {
  return tipos.some((tipo) => normalizarTipo(tipo).includes("rapido"));
}

export function VehiculosPage() {
  const { alert, toast } = useAlert();
  const { vehiculos: permisosVehiculos, isAdmin, puedeCrear, puedeImprimir } = usePermisos();
  const { solicitudes: solicitudesEdicion } = useSolicitudesEdicion();
  const {
    vehiculos,
    paginacion,
    filtros,
    setFiltros,
    loading,
    error,
    tipos,
    talleres,
    recargar,
    recargarTipos,
    recargarTalleres,
    crear,
    actualizar,
    cambiarEstado,
    cargarMantenimientos,
    crearMantenimiento,
    actualizarMantenimiento,
    eliminarMantenimiento,
    reactivarMantenimiento,
  } = useVehiculos();

  const [stats, setStats] = useState<Vehiculo[]>([]);
  const [showForm, setShowForm] = useState(false);
  const [editTarget, setEditTarget] = useState<Vehiculo | null>(null);
  const [detalle, setDetalle] = useState<Vehiculo | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [solicitudVehiculo, setSolicitudVehiculo] = useState<Vehiculo | null>(null);
  const [mantenimientoOpen, setMantenimientoOpen] = useState(false);
  const [mantenimientoVehiculo, setMantenimientoVehiculo] = useState<Vehiculo | null>(null);
  const [mantenimientoSoloLectura, setMantenimientoSoloLectura] = useState(false);
  const [asignarOpen, setAsignarOpen] = useState(false);
  const [asignarVehiculo, setAsignarVehiculo] = useState<Vehiculo | null>(null);
  const [asignarTipo, setAsignarTipo] = useState<string | null>(null);
  const [mantenimientoTarget, setMantenimientoTarget] = useState<VehiculoMantenimiento | null>(null);
  const [aceptarAsignacionId, setAceptarAsignacionId] = useState<number | null>(null);
  const [mantRapidoOpen, setMantRapidoOpen] = useState(false);
  const [mantRapidoVehiculo, setMantRapidoVehiculo] = useState<Vehiculo | null>(null);
  const [mantRapidoAsignacion, setMantRapidoAsignacion] = useState<AsignacionMantenimiento | null>(null);
  const [mantRapidoTarget, setMantRapidoTarget] = useState<VehiculoMantenimiento | null>(null);
  const [mantRapidoSoloLectura, setMantRapidoSoloLectura] = useState(false);
  const [activeTab, setActiveTab] = useState("flota");
  const [kpiFiltro, setKpiFiltro] = useState<KpiFiltro | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    vehiculo: Vehiculo;
    mantenimiento: VehiculoMantenimiento;
    asignacion?: AsignacionMantenimiento | null;
  } | null>(null);
  const [detalleAsignacion, setDetalleAsignacion] = useState<AsignacionMantenimiento | null>(null);
  const [printAsignacion, setPrintAsignacion] = useState<AsignacionMantenimiento | null>(null);

  const { user } = useAuth();
  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  const handleOpenDraft = useCallback(
    (key: string) => {
      if (key.startsWith("periodo.") || key.startsWith("cupon.")) {
        setActiveTab("cupones");
        requestOpenDraft("vehiculos-cupones", key);
        return;
      }
      if (key === "vehiculo.create") {
        setEditTarget(null);
        setActiveTab("flota");
        setShowForm(true);
        return;
      }
      if (key.startsWith("vehiculo.edit.")) {
        const id = Number(key.slice("vehiculo.edit.".length));
        const v = vehiculos.find((x) => x.vehiculoId === id);
        if (v) {
          setEditTarget(v);
          setActiveTab("flota");
          setShowForm(true);
        }
        return;
      }
      if (key.startsWith("mantenimiento.")) {
        toast.info("Abre el vehículo correspondiente para retomar este borrador.");
      }
      if (key === "asignaciones") {
        if (!isAdmin) {
          toast.warning("Solo los administradores pueden ver las asignaciones.");
          return;
        }
        setActiveTab("asignaciones");
        return;
      }
      if (key.startsWith("asignacion.")) {
        const id = Number(key.slice("asignacion.".length));
        if (!Number.isNaN(id)) {
          setActiveTab("flota");
          setAceptarAsignacionId(id);
        }
      }
    },
    [vehiculos, stats, toast, isAdmin]
  );

  useEffect(() => {
    const pendingKey = consumeDraftOpenRequest("vehiculos");
    if (pendingKey) handleOpenDraft(pendingKey);
    return subscribeOpenDraft((module, key) => {
      if (module === "vehiculos") handleOpenDraft(key);
    });
  }, [handleOpenDraft]);
  const printList = usePrintList<Vehiculo>({
    titulo: "Reporte de Vehículos",
    impresoPor,
    filtros: filtros.busqueda ? `Búsqueda: "${filtros.busqueda}"` : undefined,
    fetchAll: async () => {
      const res = await vehiculosService.getVehiculos({ pagina: 1, tamanio: 500, estadoOperativo: filtros.estadoOperativo, estado: filtros.estado, busqueda: filtros.busqueda });
      return res.items;
    },
    columnas: () => ["Código", "Unidad", "Tipo", "Marca / Modelo", "Año", "Placa", "Estado operativo", "Origen", "Valor", "Estado"],
    filas: (list) =>
      list.map((v) => [
        v.codigo || "—",
        v.noUnidad || "—",
        v.tipoNombre || "—",
        `${v.marca} ${v.modelo}`,
        v.anio != null ? String(v.anio) : "—",
        v.placa || "—",
        v.estadoOperativo,
        v.origen,
        formatMoneda(Number(v.valorUnitario || 0)),
        v.estado,
      ]),
  });

  const cargarStats = useCallback(async () => {
    try {
      const lista = await vehiculosService.getVehiculos({ pagina: 1, tamanio: 500 });
      setStats(lista.items);
    } catch {
      // Conservar las estadísticas previas ante fallos de red.
    }
  }, []);

  useEffect(() => {
    void cargarStats();
  }, [cargarStats]);

  useDataChanged(["vehiculos", "emergencias"], () => {
    void recargar();
    void cargarStats();
  });

  const resumen = useMemo(() => {
    const activos = stats.filter((v) => v.estado === "Activo");
    const total = stats.length;
    const operativas = activos.filter((v) => v.estadoOperativo === "Operativa" || v.estadoOperativo === "En Servicio").length;
    const mantenimiento = activos.filter((v) => v.estadoOperativo === "Mantenimiento").length;
    const donados = activos.filter((v) => v.origen === "Donado").length;
    const valor = activos.reduce((s, v) => s + Number(v.valorUnitario || 0), 0);
    const bajas = stats.filter((v) => v.estado === "Inactivo").length;
    return { total, operativas, mantenimiento, donados, valor, bajas };
  }, [stats]);

  const aplicarFiltros = useCallback(
    (patch: Partial<VehiculoFiltros>) => {
      setKpiFiltro(null);
      setFiltros(patch);
    },
    [setFiltros],
  );

  const vehiculosVista = useMemo(() => {
    if (!kpiFiltro) return vehiculos;
    const base = stats.length > 0 ? stats : vehiculos;

    switch (kpiFiltro) {
      case "operativas":
        return base.filter(
          (v) => v.estado === "Activo" && (v.estadoOperativo === "Operativa" || v.estadoOperativo === "En Servicio"),
        );
      case "mantenimiento":
        return base.filter((v) => v.estado === "Activo" && v.estadoOperativo === "Mantenimiento");
      case "donados":
        return base.filter((v) => v.estado === "Activo" && v.origen === "Donado");
      case "bajas":
        return base.filter((v) => v.estado === "Inactivo");
      case "valor":
        return base
          .filter((v) => v.estado === "Activo")
          .sort((a, b) => Number(b.valorUnitario) - Number(a.valorUnitario));
      default:
        return base;
    }
  }, [kpiFiltro, stats, vehiculos]);

  const hayFiltros = Boolean(
    filtros.busqueda || filtros.tipoId || filtros.estadoOperativo || filtros.origen || filtros.estado || kpiFiltro,
  );

  function seleccionarKpi(filtro: KpiFiltro) {
    setActiveTab("flota");
    const siguiente = kpiFiltro === filtro ? null : filtro;
    setKpiFiltro(siguiente);
    if (siguiente) {
      setFiltros({
        busqueda: "",
        tipoId: undefined,
        estadoOperativo: undefined,
        origen: undefined,
        estado: undefined,
        pagina: 1,
      });
    }
  }

  async function abrirDetalle(v: Vehiculo) {
    setDetalle(v);
    setDrawerOpen(true);
    try {
      setDetalle(await vehiculosService.getVehiculoById(v.vehiculoId));
    } catch {
      /* mantiene el registro de la lista */
    }
  }

  async function handleSubmit(data: VehiculoCreate) {
    try {
      if (editTarget) {
        await actualizar(editTarget.vehiculoId, data);
        if (estadoSolicitudActiva(solicitudesEdicion, "vehiculos", editTarget.vehiculoId) === "Aprobada") {
          await solicitudEdicionService.consumir("vehiculos", editTarget.vehiculoId);
          emitDataChanged("notificaciones", "solicitudes");
        }
        toast.success("Vehículo actualizado correctamente");
        if (drawerOpen && detalle?.vehiculoId === editTarget.vehiculoId) {
          setDetalle(await vehiculosService.getVehiculoById(editTarget.vehiculoId));
        }
      } else {
        await crear(data);
        toast.success("Vehículo registrado correctamente");
      }
      setEditTarget(null);
      await cargarStats();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar el vehículo");
      throw e;
    }
  }

  async function toggleEstado(v: Vehiculo) {
    const bajar = v.estado === "Activo";
    const ok = await alert.confirm(
      bajar ? "Dar de baja vehículo" : "Reactivar vehículo",
      bajar
        ? `${v.marca} ${v.modelo} se marcará como inactivo en las unidades y en inventario.`
        : `${v.marca} ${v.modelo} volverá a estar activo en las unidades y en inventario.`,
    );
    if (!ok) return;
    try {
      const actualizado = await cambiarEstado(v.vehiculoId, bajar ? "Inactivo" : "Activo");
      setDetalle((prev) => (prev && prev.vehiculoId === actualizado.vehiculoId ? { ...prev, ...actualizado } : prev));
      await cargarStats();
      toast.success(bajar ? "Vehículo dado de baja" : "Vehículo reactivado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cambiar el estado");
    }
  }

  async function cambiarEstadoOperativoRapido(v: Vehiculo, nuevoEstado: EstadoOperativo) {
    if (v.estadoOperativo === nuevoEstado) return;
    const ok = await alert.confirm(
      "Cambiar estado operativo",
      `${v.marca} ${v.modelo} pasará a ${nuevoEstado}.`,
    );
    if (!ok) return;
    try {
      const actualizado = await vehiculosService.cambiarEstadoOperativo(v.vehiculoId, nuevoEstado);
      setDetalle((prev) => (prev && prev.vehiculoId === actualizado.vehiculoId ? { ...prev, ...actualizado } : prev));
      await recargar();
      await cargarStats();
      toast.success("Estado operativo actualizado");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cambiar el estado operativo");
    }
  }

  function abrirNuevoMantenimiento(v: Vehiculo) {
    setMantenimientoVehiculo(v);
    setMantenimientoTarget(null);
    setMantenimientoSoloLectura(false);
    setMantenimientoOpen(true);
  }

  function abrirAsignarMantenimiento(v: Vehiculo) {
    setAsignarVehiculo(v);
    setAsignarTipo(null);
    setAsignarOpen(true);
  }

  function abrirAsignarDesdeCabecera(tipo?: string) {
    setAsignarVehiculo(null);
    setAsignarTipo(tipo ?? null);
    setAsignarOpen(true);
  }

  async function registrarDesdeAsignacion(vehiculoId: number, asignacion?: AsignacionMantenimiento | null) {
    try {
      const v = await vehiculosService.getVehiculoById(vehiculoId);
      setAceptarAsignacionId(null);
      if (asignacion && esMantenimientoRapido(asignacion.tipoServicio, asignacion.mantenimientoTipo)) {
        setMantRapidoVehiculo(v);
        setMantRapidoAsignacion(asignacion);
        setMantRapidoTarget(null);
        setMantRapidoSoloLectura(false);
        setMantRapidoOpen(true);
        return;
      }
      setMantenimientoVehiculo(v);
      setMantenimientoTarget(null);
      setMantenimientoSoloLectura(false);
      setMantenimientoOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo abrir la unidad");
    }
  }

  async function guardarMantenimientoRapido(data: VehiculoMantenimientoCreate) {
    const vehiculoId = data.vehiculoId ?? mantRapidoVehiculo?.vehiculoId;
    if (!vehiculoId) return;
    const { vehiculoId: _omit, ...payload } = data;
    if (mantRapidoTarget) {
      await actualizarMantenimiento(mantRapidoTarget.mantenimientoId, payload);
    } else {
      await crearMantenimiento(vehiculoId, payload);
    }
    toast.success(
      mantRapidoTarget
        ? "Mantenimiento rápido actualizado"
        : "Mantenimiento rápido registrado y tarea completada",
    );
    setMantRapidoOpen(false);
    setMantRapidoAsignacion(null);
    setMantRapidoTarget(null);
    await cargarStats();
  }

  async function verMantenimientoAsignacion(asignacion: AsignacionMantenimiento) {
    if (!asignacion.mantenimientoId) return;
    try {
      const vehiculoId = asignacion.vehiculoId;
      const mantenimientoId = asignacion.mantenimientoId;
      const v = await vehiculosService.getVehiculoById(vehiculoId);
      const listado = await cargarMantenimientos(vehiculoId, false);
      let m = listado.find((x) => x.mantenimientoId === mantenimientoId) ?? null;
      if (!m) {
        const incluyendoEliminados = await cargarMantenimientos(vehiculoId, true);
        m = incluyendoEliminados.find((x) => x.mantenimientoId === mantenimientoId) ?? null;
      }
      if (!m) {
        toast.error("No se encontró la hoja de mantenimiento vinculada.");
        return;
      }
      if (esMantenimientoRapido(asignacion.tipoServicio, asignacion.mantenimientoTipo, m.tipo)) {
        setMantRapidoVehiculo(v);
        setMantRapidoAsignacion(asignacion);
        setMantRapidoTarget(m);
        setMantRapidoSoloLectura(true);
        setMantRapidoOpen(true);
        return;
      }
      setMantenimientoVehiculo(v);
      setMantenimientoTarget(m);
      setMantenimientoSoloLectura(true);
      setMantenimientoOpen(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo abrir el mantenimiento");
    }
  }

  async function asignarMantenimiento(data: AsignarMantenimiento) {
    try {
      await vehiculosService.asignarMantenimiento(data);
      toast.success("Servicio asignado y notificado al usuario.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo asignar el servicio");
      throw e;
    }
  }

  async function reenviarAsignacionMantenimiento(asignacion: AsignacionMantenimiento) {
    try {
      await vehiculosService.reenviarAsignacion(asignacion.asignacionId);
      toast.success("Asignación reenviada y notificada al piloto.");
      emitDataChanged("vehiculos", "notificaciones");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo reenviar la asignación.");
    }
  }

  async function eliminarAsignacionMantenimiento(asignacion: AsignacionMantenimiento) {
    const ok = await alert.confirm(
      "Eliminar asignación",
      "¿Eliminar permanentemente esta asignación? No se puede deshacer.",
    );
    if (!ok) return;
    try {
      await vehiculosService.eliminarAsignacion(asignacion.asignacionId);
      toast.success("Asignación eliminada permanentemente.");
      emitDataChanged("vehiculos", "notificaciones");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar la asignación.");
    }
  }

  function abrirHojaMantenimiento(m: VehiculoMantenimiento) {
    if (!detalle) return;
    if (esMantenimientoRapido(m.tipo)) {
      setMantRapidoVehiculo(detalle);
      setMantRapidoAsignacion(null);
      setMantRapidoTarget(m);
      setMantRapidoSoloLectura(false);
      setMantRapidoOpen(true);
      return;
    }
    setMantenimientoVehiculo(detalle);
    setMantenimientoTarget(m);
    setMantenimientoSoloLectura(false);
    setMantenimientoOpen(true);
  }

  async function abrirImpresion(vehiculo: Vehiculo, mantenimiento: VehiculoMantenimiento) {
    let asignacion: AsignacionMantenimiento | null = null;
    if (esMantenimientoRapido(mantenimiento.tipo)) {
      try {
        const asignaciones = await vehiculosService.getAsignaciones();
        asignacion = asignaciones.find((a) => a.mantenimientoId === mantenimiento.mantenimientoId) ?? null;
      } catch {
        asignacion = null;
      }
    }
    setPrintTarget({ vehiculo, mantenimiento, asignacion });
  }

  async function finalizarMantenimientoPorId(mantenimientoId: number): Promise<void> {
    const actualizado = await vehiculosService.finalizarMantenimiento(mantenimientoId);
    setDetalle((prev) => (prev && prev.vehiculoId === actualizado.vehiculoId ? actualizado : prev));
    setMantenimientoVehiculo((prev) => (prev && prev.vehiculoId === actualizado.vehiculoId ? actualizado : prev));
    setMantenimientoTarget((prev) => {
      if (!prev || prev.mantenimientoId !== mantenimientoId) return prev;
      return (
        actualizado.mantenimientos?.find((m) => m.mantenimientoId === mantenimientoId) ?? {
          ...prev,
          estado: "Finalizado",
        }
      );
    });
    await recargar();
    await cargarStats();
    emitDataChanged("vehiculos", "emergencias", "dashboard");
  }

  async function finalizarMantenimiento(_v: Vehiculo, m: VehiculoMantenimiento): Promise<void> {
    await finalizarMantenimientoPorId(m.mantenimientoId);
  }

  async function finalizarMantenimientoDesdeDrawer(v: Vehiculo, m: VehiculoMantenimiento): Promise<void> {
    try {
      await finalizarMantenimiento(v, m);
      toast.success("Mantenimiento finalizado y unidad liberada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo finalizar el mantenimiento");
    }
  }

  async function finalizarMantenimientoDesdeModal(mantenimientoId: number): Promise<void> {
    try {
      await finalizarMantenimientoPorId(mantenimientoId);
      toast.success("Mantenimiento finalizado y unidad liberada");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo finalizar el mantenimiento");
      throw e;
    }
  }

  async function guardarMantenimientoDesdeDetalle(data: VehiculoMantenimientoCreate) {
    const { vehiculoId, ...payload } = data;
    const vehiculoDestino = vehiculoId ?? mantenimientoVehiculo?.vehiculoId;
    if (!vehiculoDestino) return;
    try {
      const guardado = mantenimientoTarget
        ? await actualizarMantenimiento(mantenimientoTarget.mantenimientoId, payload)
        : await crearMantenimiento(vehiculoDestino, payload);
      if (guardado) setMantenimientoTarget(guardado);
      const esPasoPrevioFinalizacion = Boolean(
        mantenimientoTarget && mantenimientoTarget.estado === "En proceso" && data.estado === "En proceso",
      );
      if (!esPasoPrevioFinalizacion) {
        toast.success(
          data.estado === "Finalizado"
            ? "Mantenimiento finalizado"
            : mantenimientoTarget
              ? "Hoja de mantenimiento actualizada"
              : "Ingreso de mantenimiento registrado",
        );
      }
      const actualizado = await vehiculosService.getVehiculoById(vehiculoDestino);
      setDetalle(actualizado);
      setMantenimientoVehiculo(actualizado);
      await cargarStats();
      return guardado;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo guardar la hoja de mantenimiento");
      throw e;
    }
  }

  const tabs: TabItem[] = [
    {
      id: "flota",
      label: "Unidades",
      icon: <Truck size={16} />,
      content: (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-end gap-2">
            <div className="relative min-w-[220px] flex-1 max-w-full">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-3)" }} />
              <input
                className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm outline-none"
                style={{
                  borderColor: "var(--border)",
                  color: "var(--text-1)",
                  background: "var(--bg-input)",
                }}
                placeholder="Buscar por código, placa, marca o modelo…"
                value={filtros.busqueda ?? ""}
                onChange={(e) => aplicarFiltros({ busqueda: e.target.value, pagina: 1 })}
              />
            </div>
            <div className="w-44">
              <SelectField
                label=""
                placeholder="Todos los tipos"
                value={filtros.tipoId ? String(filtros.tipoId) : ""}
                onChange={(v) => aplicarFiltros({ tipoId: v ? Number(v) : undefined, pagina: 1 })}
                options={tipos.map((t) => ({ value: String(t.id), label: t.nombre }))}
              />
            </div>
            <div className="w-48">
              <SelectField
                label=""
                placeholder="Todos los estados"
                value={filtros.estadoOperativo ?? ""}
                onChange={(v) => aplicarFiltros({ estadoOperativo: v || undefined, pagina: 1 })}
                options={ESTADOS_OPERATIVOS.map((v) => ({ value: v, label: v }))}
              />
            </div>
            <div className="w-44">
              <SelectField
                label=""
                placeholder="Todos los registros"
                value={filtros.estado ?? ""}
                onChange={(v) => aplicarFiltros({ estado: (v as "Activo" | "Inactivo") || undefined, pagina: 1 })}
                options={[
                  { value: "Activo", label: "Activos" },
                  { value: "Inactivo", label: "Inactivos / Bajas" },
                ]}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <FiltroEliminados
                visible={isAdmin}
                checked={filtros.estado === "Inactivo"}
                onChange={(v) => aplicarFiltros({ estado: v ? "Inactivo" : undefined, pagina: 1 })}
                label="Papelera (bajas)"
              />
              {puedeImprimir("vehiculos") && (
                <Button variant="outline" onClick={() => void printList.imprimir()}>
                  <Printer size={16} />
                  Imprimir
                </Button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <Button variant="brand-outline" onClick={() => abrirAsignarDesdeCabecera("Mantenimiento completo")}>
                  <Wrench size={16} />
                  Asignación Mantenimiento
                </Button>
              )}
              {isAdmin && (
                <Button variant="brand-outline" onClick={() => abrirAsignarDesdeCabecera("Mantenimiento rápido")}>
                  <Wrench size={16} />
                  Asignación Mantenimiento Rápido
                </Button>
              )}
              {puedeCrear("vehiculos") && (
                <Button
                  onClick={() => {
                    setEditTarget(null);
                    setShowForm(true);
                  }}
                >
                  <Plus size={16} />
                  Nuevo vehículo
                </Button>
              )}
            </div>
          </div>

          {error && (
            <div
              className="flex items-center gap-2 rounded-xl border px-3 py-2 text-sm"
              style={{ borderColor: "var(--brand-300)", background: "var(--brand-100)", color: "var(--brand-700)" }}
            >
              <AlertTriangle size={16} />
              {error}
            </div>
          )}

          {loading && !kpiFiltro ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-44 w-full rounded-2xl" />
              ))}
            </div>
          ) : vehiculosVista.length === 0 ? (
            <div className="rounded-2xl" style={CARD_STYLE}>
              <EmptyState
                icon={Truck}
                title={hayFiltros ? "Sin resultados" : "Sin vehículos registrados"}
                description={
                  hayFiltros
                    ? "No hay vehículos que coincidan con los filtros o la vista seleccionada."
                    : "Usa el botón «Nuevo vehículo» de la barra superior para registrar la primera unidad."
                }
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {vehiculosVista.map((v) => (
                <VehiculoCard key={v.vehiculoId} vehiculo={v} onSelect={() => void abrirDetalle(v)} />
              ))}
            </div>
          )}

          {!kpiFiltro && paginacion.totalPaginas > 1 && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs" style={{ color: "var(--text-2)" }}>
                Página {paginacion.paginaActual} de {paginacion.totalPaginas} · {paginacion.totalItems} vehículos
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={paginacion.paginaActual <= 1}
                  onClick={() => aplicarFiltros({ pagina: paginacion.paginaActual - 1 })}
                >
                  <ChevronLeft size={14} />
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={paginacion.paginaActual >= paginacion.totalPaginas}
                  onClick={() => aplicarFiltros({ pagina: paginacion.paginaActual + 1 })}
                >
                  Siguiente
                  <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: "cupones",
      label: "Cupones",
      icon: <Ticket size={16} />,
      content: <CuponesTab />,
    },
    {
      id: "mantenimiento",
      label: "Historial",
      icon: <History size={16} />,
      content: (
        <MantenimientoTab
          vehiculos={stats.length > 0 ? stats : vehiculos}
          cargarMantenimientos={cargarMantenimientos}
          onChanged={async () => {
            await recargar();
            await cargarStats();
          }}
          onImprimir={abrirImpresion}
          onFinalizar={finalizarMantenimiento}
          onEditar={(v, m) => {
            if (esMantenimientoRapido(m.tipo)) {
              setMantRapidoVehiculo(v);
              setMantRapidoAsignacion(null);
              setMantRapidoTarget(m);
              setMantRapidoSoloLectura(false);
              setMantRapidoOpen(true);
              return;
            }
            setMantenimientoVehiculo(v);
            setMantenimientoTarget(m);
            setMantenimientoSoloLectura(false);
            setMantenimientoOpen(true);
          }}
          onEliminar={async (_vehiculoId, m) => {
            await eliminarMantenimiento(m.mantenimientoId);
          }}
          onReactivar={async (m) => {
            await reactivarMantenimiento(m.mantenimientoId);
          }}
        />
      ),
    },
    ...(isAdmin ? [{
      id: "asignaciones",
      label: "Asignaciones",
      icon: <ClipboardList size={16} />,
      content: (
        <AsignacionesTab
          onVerMantenimiento={(asignacion) => void verMantenimientoAsignacion(asignacion)}
          onRegistrar={(asignacion) => void registrarDesdeAsignacion(asignacion.vehiculoId, asignacion)}
          onReenviar={(asignacion) => void reenviarAsignacionMantenimiento(asignacion)}
          onEliminar={(asignacion) => void eliminarAsignacionMantenimiento(asignacion)}
          onVerDetalle={(a) => setDetalleAsignacion(a)}
          onImprimir={(a) => setPrintAsignacion(a)}
        />
      ),
    }] : []),
  ];

  return (
    <div className="p-4 sm:px-6 sm:py-7" style={{ background: "var(--bg-hover)", minHeight: "100vh", boxSizing: "border-box" }}>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold" style={{ color: "var(--neutral-900)" }}>
            Vehículos
          </h1>
          <p className="text-sm" style={{ color: "var(--text-2)" }}>
            33ª Compañía de Bomberos Voluntarios — Unidades, cupones de combustible y mantenimiento
          </p>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          label="Unidades"
          value={String(resumen.total)}
          icon={<Truck size={20} />}
          active={kpiFiltro === "unidades"}
          onClick={() => seleccionarKpi("unidades")}
        />
        <KpiCard
          label="Operativas"
          value={String(resumen.operativas)}
          icon={<Fuel size={20} />}
          color="var(--success-600)"
          active={kpiFiltro === "operativas"}
          onClick={() => seleccionarKpi("operativas")}
        />
        <KpiCard
          label="En mantenimiento"
          value={String(resumen.mantenimiento)}
          icon={<Wrench size={20} />}
          color="var(--warning-600)"
          active={kpiFiltro === "mantenimiento"}
          onClick={() => seleccionarKpi("mantenimiento")}
        />
        <KpiCard
          label="Donados"
          value={String(resumen.donados)}
          icon={<Gift size={20} />}
          color="var(--brand-600)"
          active={kpiFiltro === "donados"}
          onClick={() => seleccionarKpi("donados")}
        />
        <KpiCard
          label="Bajas"
          value={String(resumen.bajas)}
          icon={<Ban size={20} />}
          color="var(--brand-600)"
          active={kpiFiltro === "bajas"}
          onClick={() => seleccionarKpi("bajas")}
        />
        <KpiCard
          label="Valor de las unidades"
          value={formatMoneda(resumen.valor)}
          icon={<Wallet size={20} />}
          active={kpiFiltro === "valor"}
          onClick={() => seleccionarKpi("valor")}
        />
      </div>

      <Tabs tabs={tabs} value={activeTab} onChange={setActiveTab} variant="glass" />

      <VehiculoFormModal
        open={showForm}
        onClose={() => {
          setShowForm(false);
          setEditTarget(null);
        }}
        vehiculo={editTarget}
        tipos={tipos}
        onSubmit={handleSubmit}
        onTipoCreado={() => void recargarTipos()}
      />

      <VehiculoDrawer
        open={drawerOpen}
        vehiculo={detalle}
        onClose={() => setDrawerOpen(false)}
        onEdit={(v) => {
          setEditTarget(v);
          setShowForm(true);
        }}
        onToggleEstado={toggleEstado}
        onCambioEstadoOperativo={cambiarEstadoOperativoRapido}
        onAddMantenimiento={abrirNuevoMantenimiento}
        onAsignarMantenimiento={abrirAsignarMantenimiento}
        onEditMantenimiento={abrirHojaMantenimiento}
        onFinalizarMantenimiento={finalizarMantenimientoDesdeDrawer}
        onSolicitarEdicion={(v) => {
          if (estadoSolicitudActiva(solicitudesEdicion, "vehiculos", v.vehiculoId) === "Aprobada") {
            setEditTarget(v);
            setShowForm(true);
          } else {
            setSolicitudVehiculo(v);
          }
          setDrawerOpen(false);
        }}
      />

      <AsignarMantenimientoModal
        open={asignarOpen}
        vehiculos={stats.length > 0 ? stats : vehiculos}
        vehiculoInicial={asignarVehiculo}
        tipoInicial={asignarTipo}
        onClose={() => {
          setAsignarOpen(false);
          setAsignarVehiculo(null);
          setAsignarTipo(null);
        }}
        onSubmit={asignarMantenimiento}
      />

      <MantenimientoModal
        open={mantenimientoOpen}
        onClose={() => {
          setMantenimientoOpen(false);
          setMantenimientoTarget(null);
          setMantenimientoSoloLectura(false);
        }}
        vehiculo={mantenimientoVehiculo}
        mantenimiento={mantenimientoTarget}
        talleres={talleres}
        vehiculos={stats.length > 0 ? stats : vehiculos}
        onSubmit={guardarMantenimientoDesdeDetalle}
        onTallerCreado={() => void recargarTalleres()}
        readOnly={mantenimientoSoloLectura}
        onFinalizar={finalizarMantenimientoDesdeModal}
      />

      <MantenimientoPrintModal
        open={Boolean(printTarget)}
        onClose={() => setPrintTarget(null)}
        vehiculo={printTarget?.vehiculo ?? null}
        mantenimiento={printTarget?.mantenimiento ?? null}
        asignacion={printTarget?.asignacion ?? null}
      />

      <AceptarAsignacionModal
        open={aceptarAsignacionId != null}
        asignacionId={aceptarAsignacionId}
        onClose={() => setAceptarAsignacionId(null)}
        onRegistrarMantenimiento={(asignacion) => void registrarDesdeAsignacion(asignacion.vehiculoId, asignacion)}
        onAceptada={() => {
          void cargarStats();
        }}
      />

      <MantenimientoRapidoModal
        open={mantRapidoOpen}
        vehiculo={mantRapidoVehiculo}
        asignacion={mantRapidoAsignacion}
        mantenimiento={mantRapidoTarget}
        readOnly={mantRapidoSoloLectura}
        onClose={() => {
          setMantRapidoOpen(false);
          setMantRapidoAsignacion(null);
          setMantRapidoTarget(null);
          setMantRapidoSoloLectura(false);
        }}
        onSubmit={guardarMantenimientoRapido}
      />

      <DetalleAsignacionModal asignacion={detalleAsignacion} onClose={() => setDetalleAsignacion(null)} />

      <AsignacionPrintModal
        open={Boolean(printAsignacion)}
        onClose={() => setPrintAsignacion(null)}
        asignacion={printAsignacion}
      />

      <SolicitarEdicionModal
        open={solicitudVehiculo !== null}
        modulo="vehiculos"
        entidadId={solicitudVehiculo?.vehiculoId ?? 0}
        referencia={solicitudVehiculo ? `${solicitudVehiculo.noUnidad || solicitudVehiculo.codigo || "Vehículo"}${solicitudVehiculo.placa ? ` · ${solicitudVehiculo.placa}` : ""}` : undefined}
        onClose={() => setSolicitudVehiculo(null)}
      />

      <PrintSheetHost
        titulo={printList.titulo}
        impresoPor={printList.impresoPor}
        filtros={printList.filtros}
        state={printList.state}
        onClose={printList.clear}
      />
    </div>
  );
}

function KpiCard({
  label,
  value,
  icon,
  color,
  active = false,
  onClick,
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  color?: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-transform hover:-translate-y-0.5"
      style={{
        background: "var(--bg-card)",
        borderRadius: "1rem",
        borderWidth: "1px",
        borderStyle: "solid",
        borderColor: active ? "var(--brand-500)" : "var(--border)",
        boxShadow: active ? "0 0 0 3px var(--brand-100)" : "var(--shadow)",
        cursor: "pointer",
      }}
      aria-label={`Ver ${label} en las tarjetas`}
      aria-pressed={active}
      title={`Mostrar ${label} en las tarjetas`}
    >
      <div
        className="flex h-10 w-10 items-center justify-center rounded-xl"
        style={{ background: "var(--bg-hover)", color: color ?? "var(--text-2)" }}
      >
        {icon}
      </div>
      <div>
        <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
          {label}
        </p>
        <p className="text-base font-extrabold" style={{ color: "var(--text-1)" }}>
          {value}
        </p>
      </div>
    </button>
  );
}
