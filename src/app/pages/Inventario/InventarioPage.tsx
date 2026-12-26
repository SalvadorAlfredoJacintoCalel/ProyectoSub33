import { useState, useEffect, useMemo, useCallback, useRef, Fragment } from "react";
import type { ElementType } from "react";
import {
  Package, Boxes, Truck, Search, Printer, X, Info, History, MapPin, Download,
  CalendarDays, Trash2, Ban, RotateCcw, Wallet, AlertOctagon, TrendingDown,
  Landmark, Eye, Barcode, Pencil,
} from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { consumeDraftOpenRequest, subscribeOpenDraft, requestOpenDraft } from "@/services/drafts/draftOpenRequest";
import { EmptyState } from "@/app/components/ui/empty-state";
import { DataTable, type DataTableColumn } from "@/app/components/ui/data-table";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { FiltroEliminados } from "@/app/components/ui/FiltroEliminados";
import { Skeleton } from "@/app/components/ui/skeleton";
import { Drawer } from "@/app/components/ui/drawer";
import { Tabs, type TabItem } from "@/app/components/ui/tabs";
import { Modal } from "@/app/components/ui/modal";
import { Badge, type BadgeVariant } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { useInventario } from "@/hooks/useInventario";
import { useDataChanged } from "@/hooks/useDataChanged";
import { useAuth } from "@/context/AuthContext";
import { usePermisos } from "@/hooks/usePermisos";
import { inventarioService } from "@/services/inventarioService";
import { estadoSolicitudActiva, solicitudEdicionService, useSolicitudesEdicion } from "@/services/solicitudEdicionService";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import { getParametros, type ParametroSistema } from "@/services/configuracionService";
import { buildFirmasOficiales, type FirmaOficial } from "@/app/components/print/firmasOficiales";
import { PrintDetailHost } from "@/app/components/print/PrintDetailHost";
import { usePrintDetail } from "@/app/components/print/usePrintDetail";
import { tipoMeta } from "@/app/pages/Inventario/MovimientosPage";
import { EquipoUnidadesPage } from "@/app/pages/Inventario/EquipoUnidadesPage";
import { ServicioInsumosPage } from "@/app/pages/Inventario/ServicioInsumosPage";
import { SolicitarEdicionModal } from "@/app/components/SolicitarEdicionModal";
import { InfoField } from "@/app/pages/Inventario/components/InfoField";
import { formatFecha, formatMoneda, toCsv, descargarCsv } from "@/app/pages/Inventario/components/format";
import {
  RegistroActivoDonacionForm,
  type RegistroActivoDonacionValue,
} from "@/app/pages/Donaciones/RegistroActivoDonacionForm";
import { InventarioCentralPrintSheet, type InventarioCentralPrintRow } from "@/app/components/print/InventarioCentralPrintSheet";
import type { InventarioItem, InventarioItemCreate } from "@/types/inventario";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";

const PAGE_SIZE = 8;

// ── Helpers ────────────────────────────────────────────────────────────────────

function stockStatus(it: InventarioItem): { variant: BadgeVariant; label: string } {
  if (it.stockActual <= 0) return { variant: "error", label: "Agotado" };
  if (it.stockActual <= it.stockMinimo) return { variant: "warning", label: "Stock bajo" };
  return { variant: "success", label: "Normal" };
}

function origenLabel(it: InventarioItem): "Central" | "Civil" {
  return it.origenRecepcion === "Civil" ? "Civil" : "Central";
}

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function nombrePeriodo(desde: string, hasta: string): string {
  const parse = (s: string) => new Date(`${s}T00:00:00`);
  const d1 = desde ? parse(desde) : null;
  const d2 = hasta ? parse(hasta) : null;
  if (d1 && d2) {
    const m1 = capitalizar(d1.toLocaleDateString("es-GT", { month: "long" }));
    const m2 = capitalizar(d2.toLocaleDateString("es-GT", { month: "long" }));
    const y1 = d1.getFullYear();
    const y2 = d2.getFullYear();
    if (m1 === m2 && y1 === y2) return `${m1} ${y1}`;
    if (y1 === y2) return `${m1} - ${m2} ${y2}`;
    return `${m1} ${y1} - ${m2} ${y2}`;
  }
  if (d1) return `${capitalizar(d1.toLocaleDateString("es-GT", { month: "long" }))} ${d1.getFullYear()}`;
  if (d2) return `${capitalizar(d2.toLocaleDateString("es-GT", { month: "long" }))} ${d2.getFullYear()}`;
  return `Año ${new Date().getFullYear()}`;
}

function anioDesdeFiltros(desde: string, hasta: string): number {
  const referencia = hasta || desde;
  if (!referencia) return new Date().getFullYear();
  const anio = Number(referencia.slice(0, 4));
  return Number.isFinite(anio) && anio > 0 ? anio : new Date().getFullYear();
}

// ── Item detail tabs ─────────────────────────────────────────────────────────

type StockFilter = "agotado" | "bajo" | null;

const STOCK_FILTER_LABEL: Record<"agotado" | "bajo", string> = {
  agotado: "Agotados",
  bajo: "Stock bajo",
};

function ItemKardex({ itemId }: { itemId: number }) {
  const { movimientos, loadMovimientos } = useInventario();
  const [cargado, setCargado] = useState(false);

  useEffect(() => {
    let active = true;
    setCargado(false);
    loadMovimientos({ itemId, pagina: 1, tamanio: 50 }).finally(() => {
      if (active) setCargado(true);
    });
    return () => {
      active = false;
    };
  }, [itemId, loadMovimientos]);

  useDataChanged("inventario", () => {
    void loadMovimientos({ itemId, pagina: 1, tamanio: 50 });
  });

  if (!cargado) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    );
  }

  if (movimientos.length === 0) {
    return (
      <EmptyState
        icon={History}
        title="Sin movimientos"
        description="El historial de movimientos (kardex) de este item aparecerá aquí."
      />
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr style={{ color: "var(--text-3)" }}>
            <th className="py-2 pr-3 text-left font-semibold">Fecha</th>
            <th className="py-2 pr-3 text-left font-semibold">Tipo</th>
            <th className="py-2 pr-3 text-left font-semibold">Cantidad</th>
            <th className="py-2 pr-3 text-left font-semibold">Motivo</th>
            <th className="py-2 text-left font-semibold">Responsable</th>
          </tr>
        </thead>
        <tbody>
          {movimientos.map((m) => {
            const t = tipoMeta(m);
            return (
              <tr key={m.movimientoId} className="border-t" style={{ borderColor: "var(--border)" }}>
                <td className="py-2 pr-3" style={{ color: "var(--text-2)" }}>{formatFecha(m.fechaHora)}</td>
                <td className="py-2 pr-3"><Badge variant={t.variant} size="sm">{t.label}</Badge></td>
                <td className="py-2 pr-3 font-medium" style={{ color: "var(--text-1)" }}>{m.cantidad}</td>
                <td className="py-2 pr-3" style={{ color: "var(--text-2)" }}>{m.motivo || "—"}</td>
                <td className="py-2" style={{ color: "var(--text-2)" }}>{m.responsableNombre || "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ItemUbicaciones({ itemId }: { itemId: number }) {
  const {
    equipoUnidades, servicioInsumos, catalogos,
    loadEquipoUnidades, loadServicioInsumos, loadCatalogos,
  } = useInventario();
  const [cargado, setCargado] = useState(false);

  useEffect(() => {
    let active = true;
    setCargado(false);
    Promise.all([loadEquipoUnidades(), loadServicioInsumos(), loadCatalogos()]).finally(() => {
      if (active) setCargado(true);
    });
    return () => {
      active = false;
    };
  }, [itemId, loadEquipoUnidades, loadServicioInsumos, loadCatalogos]);

  useDataChanged("inventario", () => {
    void Promise.all([loadEquipoUnidades(), loadServicioInsumos(), loadCatalogos()]);
  });

  if (!cargado) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    );
  }

  const unidades = equipoUnidades.filter((e) => e.itemId === itemId);
  const servicios = servicioInsumos.filter((s) => s.itemId === itemId);

  if (unidades.length === 0 && servicios.length === 0) {
    return (
      <EmptyState
        icon={MapPin}
        title="Sin ubicaciones"
        description="Las unidades y servicios donde se encuentra este item aparecerán aquí."
      />
    );
  }

  const nombreUnidad = (id: number) =>
    catalogos.unidades.find((u) => u.id === id)?.nombre ?? `Unidad #${id}`;

  return (
    <div className="flex flex-col gap-5">
      <section>
        <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em]" style={{ color: "var(--text-3)" }}>
          <Truck size={14} /> En Unidades ({unidades.length})
        </div>
        {unidades.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-3)" }}>No está asignado a ninguna unidad.</p>
        ) : (
          <div className="flex flex-col divide-y" style={{ borderColor: "var(--border)" }}>
            {unidades.map((e) => (
              <div key={`${e.unidadId}-${e.itemId}`} className="flex items-center justify-between gap-3 py-2.5" style={{ borderColor: "var(--border)" }}>
                <span className="flex items-center gap-2 text-sm" style={{ color: "var(--text-1)" }}>
                  <Truck size={14} style={{ color: "var(--text-3)" }} /> {nombreUnidad(e.unidadId)}
                  {e.unidadCodigo && <span className="font-mono text-[11px]" style={{ color: "var(--text-3)" }}>{e.unidadCodigo}</span>}
                </span>
                <span className="shrink-0 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                  {e.cantidadAsignada}
                  {e.unidadMedida ? <span className="ml-1 text-xs font-normal" style={{ color: "var(--text-3)" }}>{e.unidadMedida}</span> : null}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.08em]" style={{ color: "var(--text-3)" }}>
          <Boxes size={14} /> En Servicios ({servicios.length})
        </div>
        {servicios.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--text-3)" }}>No registra consumos en servicios.</p>
        ) : (
          <div className="flex flex-col divide-y" style={{ borderColor: "var(--border)" }}>
            {servicios.map((s) => (
              <div key={`${s.servicioId}-${s.itemId}`} className="flex items-center justify-between gap-3 py-2.5" style={{ borderColor: "var(--border)" }}>
                <span className="flex items-center gap-2 text-sm" style={{ color: "var(--text-1)" }}>
                  <Boxes size={14} style={{ color: "var(--text-3)" }} /> {s.servicioNumero}
                  {s.paciente && <span className="text-xs" style={{ color: "var(--text-3)" }}>{s.paciente}</span>}
                </span>
                <span className="shrink-0 text-sm font-semibold" style={{ color: "var(--text-1)" }}>
                  {s.cantidad}
                  {s.unidadMedida ? <span className="ml-1 text-xs font-normal" style={{ color: "var(--text-3)" }}>{s.unidadMedida}</span> : null}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

// ─── Items Tab ───────────────────────────────────────────────────────────────

function ItemsTab({ stockFilter, onClearStockFilter, focusItemId }: { stockFilter: StockFilter; onClearStockFilter: () => void; focusItemId?: number | null }) {
  const { items, paginacion, loading, loadItems, createItem, updateItem, deleteItem, darDeBajaItem } = useInventario();
  const { alert, toast } = useAlert();
  const { user } = useAuth();
  const { inventario: permisosInventario, isAdmin, puedeCrear, puedeImprimir, puedeEliminar } = usePermisos();
  const { solicitudes: solicitudesEdicion } = useSolicitudesEdicion();
  const submitLock = useSubmitLock();

  const [search, setSearch] = useState("");
  const [origenFilter, setOrigenFilter] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [mostrarBajas, setMostrarBajas] = useState(false);
  const [page, setPage] = useState(1);

  const [showIngreso, setShowIngreso] = useState(false);
  const [ingresoSaving, setIngresoSaving] = useState(false);

  const [selectedItem, setSelectedItem] = useState<InventarioItem | null>(null);
  const [solicitudItem, setSolicitudItem] = useState<InventarioItem | null>(null);
  const [editItem, setEditItem] = useState<InventarioItem | null>(null);
  const [editForm, setEditForm] = useState({ nombre: "", codigoBarras: "", ubicacion: "", unidadMedida: "", stockMinimo: "0", valorUnitario: "" });
  const [editSaving, setEditSaving] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printRows, setPrintRows] = useState<InventarioCentralPrintRow[]>([]);
  const [printTitulo, setPrintTitulo] = useState("");
  const [printAnio, setPrintAnio] = useState(new Date().getFullYear());
  const [printFirmas, setPrintFirmas] = useState<FirmaOficial[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);

  const focusSearch = useCallback(() => {
    searchRef.current?.focus();
    searchRef.current?.select();
  }, []);

  const barcodeBufRef = useRef<{ chars: string; last: number }>({ chars: "", last: 0 });

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (detailOpen || editItem || solicitudItem || showIngreso) return;

      const now = Date.now();
      const buf = barcodeBufRef.current;
      if (e.key === "Enter") {
        const code = buf.chars.trim();
        buf.chars = "";
        buf.last = 0;
        if (code.length >= 3) {
          e.preventDefault();
          void handleScan(code);
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1) return;

      if (now - buf.last > 60) buf.chars = "";
      buf.chars += e.key;
      buf.last = now;
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [detailOpen, editItem, solicitudItem, showIngreso]);

  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  async function handleImprimir() {
    if (printing) return;
    setPrinting(true);
    try {
      const [res, params] = await Promise.all([
        inventarioService.getItems({
          pagina: 1,
          tamanio: 1000,
          busqueda: search || undefined,
          stockStatus: stockFilter || undefined,
          estado: mostrarBajas ? "Baja" : undefined,
          origenRecepcion: origenFilter || undefined,
          desde: desde || undefined,
          hasta: hasta || undefined,
        }),
        getParametros().catch((): ParametroSistema[] => []),
      ]);
      const anio = anioDesdeFiltros(desde, hasta);
      setPrintRows(
        res.items.map((it) => ({
          subestacion: it.subestacion ?? "33",
          codigo: it.codigoBarras || "—",
          descripcion: it.nombre,
          valor: Number(it.total) || 0,
        }))
      );
      setPrintTitulo(
        `Sub estacion 33 de Bomberos Voluntarios San Lucas Toliman, Solola. ${nombrePeriodo(desde, hasta)}`
      );
      setPrintAnio(anio);
      setPrintFirmas(buildFirmasOficiales(params, anio));
      setPrintOpen(true);
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo preparar la impresión de inventario."));
    } finally {
      setPrinting(false);
    }
  }

  const printDetail = usePrintDetail({
    titulo: "Ficha de Item",
    impresoPor,
    buildCampos: () =>
      selectedItem
        ? [
            { label: "Sub.", value: selectedItem.subestacion ?? "33" },
            { label: "Código", value: selectedItem.codigoBarras || "—" },
            { label: "Descripción del activo", value: selectedItem.nombre },
            { label: "Origen", value: origenLabel(selectedItem) },
            { label: "Cantidad", value: `${selectedItem.stockActual} ${selectedItem.unidadMedida}` },
            { label: "Valor unitario", value: formatMoneda(selectedItem.valorUnitario) },
            { label: "Valor total", value: formatMoneda(selectedItem.total) },
            { label: "Estado", value: selectedItem.estado || "Activo" },
            { label: "Donante", value: selectedItem.nombreDonante || "—" },
            { label: "No. Recibo", value: selectedItem.noRecibo || "—" },
          ]
        : [],
  });

  useEffect(() => {
    setPage(1);
  }, [stockFilter]);

  function reloadActual() {
    loadItems({
      pagina: page,
      tamanio: PAGE_SIZE,
      busqueda: search || undefined,
      stockStatus: stockFilter || undefined,
      estado: mostrarBajas ? "Baja" : undefined,
      origenRecepcion: origenFilter || undefined,
      desde: desde || undefined,
      hasta: hasta || undefined,
    });
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadItems({
        pagina: page,
        tamanio: PAGE_SIZE,
        busqueda: search || undefined,
        stockStatus: stockFilter || undefined,
        estado: mostrarBajas ? "Baja" : undefined,
        origenRecepcion: origenFilter || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, origenFilter, desde, hasta, mostrarBajas, page, stockFilter, loadItems]);

  useDataChanged("inventario", () => {
    reloadActual();
  });

  const totalPages = Math.max(1, paginacion?.totalPaginas ?? 1);
  const total = paginacion?.total ?? 0;

  function aplicarUltimos6Meses() {
    const hoy = new Date();
    const desdeDate = new Date(hoy.getFullYear(), hoy.getMonth() - 6, hoy.getDate());
    const toISO = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setDesde(toISO(desdeDate));
    setHasta(toISO(hoy));
    setPage(1);
  }

  function openDetail(item: InventarioItem) {
    setSelectedItem(item);
    setDetailOpen(true);
  }

  useEffect(() => {
    if (!focusItemId) return;
    let active = true;
    (async () => {
      try {
        const res = await inventarioService.getItems({ pagina: 1, tamanio: 1000 });
        const item = res.items.find((x) => x.itemId === focusItemId);
        if (active && item) {
          setSelectedItem(item);
          setDetailOpen(true);
        }
      } catch {
        /* sin conexión */
      }
    })();
    return () => {
      active = false;
    };
  }, [focusItemId]);

  function clearSearch() {
    setSearch("");
    setPage(1);
    focusSearch();
  }

  async function handleScan(raw: string) {
    const code = raw.trim();
    if (!code) return;
    setSearch(code);
    setPage(1);
    setScanning(true);
    try {
      const res = await inventarioService.getItems({ pagina: 1, tamanio: 100, busqueda: code });
      const normalized = code.toUpperCase();
      const exact = res.items.find(
        (it) => (it.codigoBarras || "").trim().toUpperCase() === normalized
      );
      if (exact) {
        setSelectedItem(exact);
        setDetailOpen(true);
      } else if (res.items.length === 0) {
        toast.info(`No se encontró ningún activo para "${code}".`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo buscar el código escaneado."));
    } finally {
      setScanning(false);
    }
  }

  function abrirRegistrarIngreso() {
    if (!puedeCrear("inventario")) {
      toast.warning("No tienes permiso para registrar ingresos.");
      return;
    }
    setShowIngreso(true);
  }

  async function handleRegistrarIngreso(activo: RegistroActivoDonacionValue) {
    if (!submitLock.tryLock()) return false;
    setIngresoSaving(true);
    try {
      const dto: InventarioItemCreate = {
        categoriaInvId: 0,
        codigoBarras: activo.codigo,
        nombre: activo.descripcion,
        stockActual: Number(activo.cantidad) || 1,
        stockMinimo: 0,
        unidadMedida: "Unidad",
        valorUnitario: Number(activo.valorUnitario) || 0,
        estado: "Activo",
        esCentral: true,
        origen: "Compra Propia",
        subestacion: activo.subestacion,
        origenRecepcion: "Central",
      };
      await createItem(dto);
      toast.success("Activo registrado correctamente");
      setShowIngreso(false);
      reloadActual();
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo registrar el activo. Revisa los datos e intenta de nuevo."));
      return false;
    } finally {
      setIngresoSaving(false);
      submitLock.unlock();
    }
  }

  function abrirEdicionItem(item: InventarioItem) {
    setEditItem(item);
    setEditForm({
      nombre: item.nombre,
      codigoBarras: item.codigoBarras ?? "",
      ubicacion: item.ubicacion ?? "",
      unidadMedida: item.unidadMedida ?? "",
      stockMinimo: String(item.stockMinimo ?? 0),
      valorUnitario: item.valorUnitario == null ? "" : String(item.valorUnitario),
    });
    setDetailOpen(false);
  }

  async function handleGuardarEdicion() {
    if (!editItem || !submitLock.tryLock()) return;
    const nombre = editForm.nombre.trim();
    if (!nombre) {
      toast.error("El nombre del activo es obligatorio.");
      submitLock.unlock();
      return;
    }
    const consumir = estadoSolicitudActiva(solicitudesEdicion, "inventario", editItem.itemId) === "Aprobada";
    setEditSaving(true);
    try {
      await updateItem(editItem.itemId, {
        categoriaInvId: editItem.categoriaInvId,
        proveedorId: editItem.proveedorId ?? null,
        codigoBarras: editForm.codigoBarras.trim() || undefined,
        nombre,
        stockMinimo: Math.max(0, Number(editForm.stockMinimo) || 0),
        unidadMedida: editForm.unidadMedida.trim() || undefined,
        valorUnitario: editForm.valorUnitario === "" ? null : Math.max(0, Number(editForm.valorUnitario) || 0),
        estado: editItem.estado ?? "Activo",
        ubicacion: editForm.ubicacion.trim() || undefined,
        esCentral: !!editItem.esCentral,
      });
      if (consumir) {
        await solicitudEdicionService.consumir("inventario", editItem.itemId);
        emitDataChanged("solicitudes", "notificaciones");
      }
      toast.success("Activo actualizado correctamente.");
      setEditItem(null);
      reloadActual();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo actualizar el activo. Intenta de nuevo."));
    } finally {
      setEditSaving(false);
      submitLock.unlock();
    }
  }

  async function requestDelete(item: InventarioItem) {
    const ok = await alert.confirm(
      "¿Eliminar este registro?",
      "Esta acción no se puede deshacer. El registro será eliminado permanentemente."
    );
    if (!ok || !submitLock.tryLock()) return;
    setSubmitting(true);
    try {
      await deleteItem(item.itemId);
      toast.success("Item eliminado correctamente");
      setDetailOpen(false);
      setSelectedItem(null);
      reloadActual();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo eliminar el item. Intenta de nuevo."));
    } finally {
      setSubmitting(false);
      submitLock.unlock();
    }
  }

  async function handleDarDeBaja(item: InventarioItem) {
    const ok = await alert.confirm(
      "¿Dar de baja este item?",
      "Se registrará un movimiento de BAJA en el kardex y el stock quedará en 0."
    );
    if (!ok || !submitLock.tryLock()) return;
    setSubmitting(true);
    try {
      await darDeBajaItem(item.itemId, user?.personalId ?? null);
      toast.success("Item dado de baja correctamente");
      setDetailOpen(false);
      setSelectedItem(null);
      reloadActual();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo dar de baja el item. Intenta de nuevo."));
    } finally {
      setSubmitting(false);
      submitLock.unlock();
    }
  }

  async function handleReactivar(item: InventarioItem) {
    if (!submitLock.tryLock()) return;
    setSubmitting(true);
    try {
      await updateItem(item.itemId, {
        categoriaInvId: item.categoriaInvId,
        proveedorId: item.proveedorId ?? null,
        codigoBarras: item.codigoBarras ?? undefined,
        nombre: item.nombre,
        stockMinimo: item.stockMinimo,
        unidadMedida: item.unidadMedida,
        valorUnitario: item.valorUnitario ?? null,
        estado: "Activo",
        ubicacion: item.ubicacion ?? undefined,
        esCentral: !!item.esCentral,
        origen: item.origen ?? "Compra Propia",
        donacionId: item.donacionId ?? null,
        nombreDonante: item.nombreDonante ?? undefined,
        noRecibo: item.noRecibo ?? undefined,
        subestacion: item.subestacion ?? "33",
        origenRecepcion: origenLabel(item),
      });
      toast.success("Item reactivado correctamente");
      setDetailOpen(false);
      setSelectedItem(null);
      reloadActual();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo reactivar el item. Intenta de nuevo."));
    } finally {
      setSubmitting(false);
      submitLock.unlock();
    }
  }

  const itemColumns: DataTableColumn<InventarioItem>[] = [
    {
      key: "subestacion",
      header: "Sub.",
      headerClassName: "text-center",
      className: "text-center",
      cell: (it) => <span style={{ color: "var(--text-2)" }}>{it.subestacion ?? "33"}</span>,
    },
    {
      key: "codigo",
      header: "Código",
      cell: (it) => (
        <span className="font-mono font-medium" style={{ color: "var(--text-1)" }}>
          {it.codigoBarras || "—"}
        </span>
      ),
    },
    {
      key: "nombre",
      header: "Descripción del activo",
      cell: (it) => <span style={{ color: "var(--text-1)" }}>{it.nombre}</span>,
    },
    {
      key: "origen",
      header: "Origen",
      cell: (it) => {
        const origen = origenLabel(it);
        return <Badge variant={origen === "Civil" ? "warning" : "info"} size="sm">{origen}</Badge>;
      },
    },
    {
      key: "cantidad",
      header: "Cantidad",
      headerClassName: "text-center",
      className: "text-center",
      cell: (it) => <span className="font-medium" style={{ color: "var(--text-1)" }}>{it.stockActual}</span>,
    },
    {
      key: "valor",
      header: "Valor Unit. (Q)",
      headerClassName: "text-right",
      className: "text-right",
      cell: (it) => <span style={{ color: "var(--text-2)" }}>{formatMoneda(it.valorUnitario)}</span>,
    },
    {
      key: "total",
      header: "Total (Q)",
      headerClassName: "text-right",
      className: "text-right",
      cell: (it) => <span className="font-semibold" style={{ color: "var(--text-1)" }}>{formatMoneda(it.total)}</span>,
    },
    {
      key: "acciones",
      header: "Acciones",
      headerClassName: "text-center",
      className: "text-center",
      cell: (it) => (
        <div className="flex justify-center gap-1">
          <button
            type="button"
            title="Ver"
            onClick={(e) => { e.stopPropagation(); openDetail(it); }}
            className="rounded-lg p-1.5"
            style={{ background: "var(--info-50)", color: "var(--info-700)" }}
          >
            <Eye size={15} />
          </button>
          {puedeEliminar("inventario") && (
            <button
              type="button"
              title="Eliminar"
              onClick={(e) => { e.stopPropagation(); void requestDelete(it); }}
              className="rounded-lg p-1.5"
              style={{ background: "var(--brand-50)", color: "var(--red)" }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ),
    },
  ];

  const detailTabs: TabItem[] = selectedItem
    ? [
        {
          id: "info",
          label: "Info",
          icon: <Info size={15} />,
          content: (
            <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: "14px 24px" }}>
              <InfoField label="Sub." value={selectedItem.subestacion ?? "33"} />
              <InfoField label="Código" value={selectedItem.codigoBarras || "—"} />
              <InfoField label="Descripción del activo" value={selectedItem.nombre} />
              <InfoField label="Origen" value={origenLabel(selectedItem)} />
              {(() => {
                const cat = selectedItem.categoriaNombre;
                if (!cat) return null;
                if (cat === "Vehículos" && !selectedItem.vehiculoId) return null;
                return <InfoField label="Categoría" value={cat} />;
              })()}
              <InfoField label="Cantidad" value={`${selectedItem.stockActual} ${selectedItem.unidadMedida}`} />
              <InfoField label="Valor unitario" value={formatMoneda(selectedItem.valorUnitario)} />
              <InfoField label="Valor total" value={formatMoneda(selectedItem.total)} />
              <InfoField label="Estado" value={selectedItem.estado || "Activo"} />
              <InfoField label="Ubicación" value={selectedItem.ubicacion || "SUB_33"} />
            </div>
          ),
        },
      ]
    : [];

  return (
    <div>
      <DataTable<InventarioItem>
        columns={itemColumns}
        data={items}
        getRowKey={(it) => it.itemId}
        loading={loading}
        serverPagination={{ page, pageSize: PAGE_SIZE, totalItems: total, totalPages }}
        onPageChange={setPage}
        onRowClick={openDetail}
        emptyIcon={Package}
        emptyTitle="No hay items registrados"
        emptyDescription="Registre un ingreso de activo para comenzar a gestionar el inventario."
        emptyAction={
          puedeCrear("inventario") ? (
            <Button variant="brand" onClick={abrirRegistrarIngreso}>
              <Package className="size-4" /> Registrar Ingreso
            </Button>
          ) : undefined
        }
        toolbar={
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full max-w-full sm:w-80">
                <span
                  className="absolute left-2.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5"
                  style={{ color: "var(--text-3)" }}
                >
                  <Barcode size={16} />
                  <Search size={12} />
                </span>
                <input
                  ref={searchRef}
                  className="w-full rounded-lg border py-2 pl-14 pr-9 text-sm outline-none"
                  style={{ borderColor: "var(--border)", color: "var(--text-1)", fontFamily: "Inter, sans-serif", background: "var(--bg-input)" }}
                  placeholder="Escanee código de barras o busque por código / descripción..."
                  value={search}
                  onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleScan(search);
                    }
                  }}
                  aria-label="Buscar en inventario"
                />
                {search && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    title="Limpiar búsqueda"
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{ color: "var(--text-3)" }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
              <select
                value={origenFilter}
                onChange={(e) => { setOrigenFilter(e.target.value); setPage(1); }}
                className="rounded-lg border px-3 py-2 text-sm outline-none"
                style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
                title="Origen"
              >
                <option value="">Todos</option>
                <option value="Central">Central</option>
                <option value="Civil">Civil</option>
              </select>
              <div className="flex items-center gap-2">
                <DateFilterInput
                  value={desde}
                  onChange={(v) => { setDesde(v); setPage(1); }}
                  title="Desde"
                />
                <span style={{ color: "var(--text-3)" }}>—</span>
                <DateFilterInput
                  value={hasta}
                  onChange={(v) => { setHasta(v); setPage(1); }}
                  title="Hasta"
                  align="right"
                />
                <Button variant="outline" size="sm" onClick={aplicarUltimos6Meses}>
                  <CalendarDays className="size-4" /> 6 meses
                </Button>
              </div>
              <FiltroEliminados
                visible={isAdmin}
                checked={mostrarBajas}
                onChange={(v) => { setMostrarBajas(v); setPage(1); }}
                label="Papelera (bajas)"
              />
              {stockFilter && (
                <span
                  className="flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold"
                  style={{ borderColor: "var(--brand-200)", background: "var(--brand-50)", color: "var(--brand-700)" }}
                >
                  {STOCK_FILTER_LABEL[stockFilter]}
                  <button type="button" onClick={onClearStockFilter} className="rounded-full p-0.5" title="Quitar filtro">
                    <X size={12} />
                  </button>
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {puedeImprimir("inventario") && (
                <Button variant="outline" onClick={() => void handleImprimir()} disabled={printing}>
                  <Printer className="size-4" /> {printing ? "Preparando..." : "Imprimir"}
                </Button>
              )}
              {puedeCrear("inventario") && (
                <Button variant="brand" onClick={abrirRegistrarIngreso}>
                  <Package className="size-4" /> Registrar Ingreso
                </Button>
              )}
            </div>
          </div>
        }
      />

      {/* Item Detail Modal */}
      <Modal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        size="xl"
        title={selectedItem?.nombre ?? "Detalle de activo"}
        description="Ficha del activo en inventario."
        icon={<Package className="size-6" />}
        footer={
          <>
            {puedeImprimir("inventario") && (
              <Button variant="outline" onClick={() => void printDetail.print()}>
                <Printer className="size-4" /> Imprimir
              </Button>
            )}
            {!isAdmin && selectedItem && (() => {
              const estado = estadoSolicitudActiva(solicitudesEdicion, "inventario", selectedItem.itemId);
              if (estado === "Pendiente") {
                return (
                  <Button variant="outline" disabled>
                    <Pencil className="size-4" /> Solicitud enviada
                  </Button>
                );
              }
              return (
                <Button
                  variant="brand"
                  onClick={() => {
                    if (estado === "Aprobada") {
                      abrirEdicionItem(selectedItem);
                      return;
                    }
                    setSolicitudItem(selectedItem);
                    setDetailOpen(false);
                  }}
                  style={estado === "Aprobada" ? { background: "var(--success-600)" } : undefined}
                >
                  <Pencil className="size-4" /> {estado === "Aprobada" ? "Editar" : "Solicitar edición"}
                </Button>
              );
            })()}
            {puedeEliminar("inventario") && (
              <Button variant="brand-outline" onClick={() => selectedItem && requestDelete(selectedItem)}>
                <Trash2 className="size-4" /> Eliminar
              </Button>
            )}
            {selectedItem && (selectedItem.estado ?? "Activo") === "Baja" ? (
              isAdmin && (
                <Button variant="brand-outline" loading={submitting} onClick={() => handleReactivar(selectedItem)}>
                  <RotateCcw className="size-4" /> Reactivar
                </Button>
              )
            ) : (
              (permisosInventario.baja || puedeEliminar("inventario")) && (
                <Button variant="brand-outline" loading={submitting} onClick={() => selectedItem && handleDarDeBaja(selectedItem)}>
                  <Ban className="size-4" /> Dar de baja
                </Button>
              )
            )}
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {selectedItem && (
            <div className="flex items-center gap-2">
              <Badge variant={stockStatus(selectedItem).variant} dot>
                {stockStatus(selectedItem).label}
              </Badge>
            </div>
          )}
          {selectedItem && <Tabs variant="glass" tabs={detailTabs} />}
        </div>
      </Modal>

      {/* Registrar ingreso de activo (formulario compartido Donaciones/Inventario) */}
      <Modal
        open={showIngreso}
        onClose={() => setShowIngreso(false)}
        size="lg"
        variant="glass"
        title="Registrar ingreso de activo"
        description="Captura el activo recibido y su valor; se incorporará al inventario."
        icon={<Package className="size-6" />}
        className="before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-[var(--grad-primary)]"
      >
        <RegistroActivoDonacionForm
          mode="Central"
          onSubmit={handleRegistrarIngreso}
          onCancel={() => setShowIngreso(false)}
          saving={ingresoSaving}
          submitLabel="Registrar ingreso"
          cancelLabel="Cancelar"
        />
      </Modal>

      <Modal
        open={editItem !== null}
        onClose={() => { if (!editSaving) setEditItem(null); }}
        size="lg"
        variant="glass"
        title="Editar activo"
        description="Actualiza los datos autorizados del activo."
        icon={<Pencil className="size-6" />}
        footer={
          <>
            <Button variant="outline" onClick={() => setEditItem(null)} disabled={editSaving}>Cancelar</Button>
            <Button variant="brand" onClick={() => void handleGuardarEdicion()} loading={editSaving}>Guardar cambios</Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs font-semibold sm:col-span-2" style={{ color: "var(--text-2)" }}>
            Nombre
            <input
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.nombre}
              onChange={(e) => setEditForm((f) => ({ ...f, nombre: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Código de barras
            <input
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.codigoBarras}
              onChange={(e) => setEditForm((f) => ({ ...f, codigoBarras: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Ubicación
            <input
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.ubicacion}
              onChange={(e) => setEditForm((f) => ({ ...f, ubicacion: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Unidad de medida
            <input
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.unidadMedida}
              onChange={(e) => setEditForm((f) => ({ ...f, unidadMedida: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Stock mínimo
            <input
              type="number"
              min={0}
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.stockMinimo}
              onChange={(e) => setEditForm((f) => ({ ...f, stockMinimo: e.target.value }))}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Valor unitario
            <input
              type="number"
              min={0}
              step="0.01"
              className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
              style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
              value={editForm.valorUnitario}
              onChange={(e) => setEditForm((f) => ({ ...f, valorUnitario: e.target.value }))}
            />
          </label>
        </div>
      </Modal>

      <SolicitarEdicionModal
        open={solicitudItem !== null}
        modulo="inventario"
        entidadId={solicitudItem?.itemId ?? 0}
        referencia={solicitudItem ? `${solicitudItem.nombre}${solicitudItem.codigoBarras ? ` (${solicitudItem.codigoBarras})` : ""}` : undefined}
        onClose={() => setSolicitudItem(null)}
      />

      <InventarioCentralPrintSheet
        open={printOpen}
        rows={printRows}
        firmas={printFirmas}
        titulo={printTitulo}
        anio={printAnio}
        onClose={() => setPrintOpen(false)}
      />

      <PrintDetailHost
        titulo={printDetail.titulo}
        impresoPor={printDetail.impresoPor}
        state={printDetail.state}
      />
    </div>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

const TOP_TABS = [
  { id: "items", label: "Items", Icon: Package },
  { id: "valorizado", label: "Valorizado", Icon: Landmark },
  { id: "equipo", label: "Equipo en Unidades", Icon: Truck },
  { id: "servicio", label: "Insumos en Servicios", Icon: Boxes },
] as const;

type TopTab = (typeof TOP_TABS)[number]["id"];

function KpiCard({
  icon: Icon,
  label,
  value,
  tone,
  hint,
  onClick,
}: {
  icon: ElementType;
  label: string;
  value: number | string;
  tone: "brand" | "error" | "warning" | "info";
  hint?: string;
  onClick?: () => void;
}) {
  const colors: Record<string, { color: string; bg: string }> = {
    brand: { color: "var(--brand-600)", bg: "var(--brand-100)" },
    error: { color: "var(--brand-700)", bg: "var(--brand-100)" },
    warning: { color: "var(--warning-700)", bg: "var(--warning-100)" },
    info: { color: "var(--info-700)", bg: "var(--info-100)" },
  };
  const c = colors[tone];
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border p-4 text-left transition"
      style={{
        borderColor: "var(--border)",
        background: "var(--bg-card)",
        boxShadow: "var(--shadow)",
        cursor: onClick ? "pointer" : "default",
      }}
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: c.bg, color: c.color }}>
        <Icon size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div
          className="truncate font-bold leading-tight"
          style={{
            fontFamily: "Manrope, sans-serif",
            color: "var(--text-1)",
            fontSize: "clamp(1.15rem, 2.2vw, 1.5rem)",
            fontVariantNumeric: "tabular-nums",
            overflowWrap: "anywhere",
          }}
        >
          {value}
        </div>
        <div className="truncate text-xs" style={{ color: "var(--text-3)" }}>
          {label}
        </div>
        {hint && <div className="truncate text-[11px]" style={{ color: c.color }}>{hint}</div>}
      </div>
    </button>
  );
}

function ResumenHeader({ onNavigate }: { onNavigate: (tab: TopTab, stockFilter?: StockFilter) => void }) {
  const { resumen, loadingResumen, loadResumen } = useInventario();

  useEffect(() => {
    loadResumen();
  }, [loadResumen]);

  useDataChanged("inventario", () => {
    void loadResumen();
  });

  if (loadingResumen && !resumen) {
    return (
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-2xl border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-card)" }}>
            <Skeleton className="h-11 w-full" />
          </div>
        ))}
      </div>
    );
  }

  if (!resumen) return null;

  return (
    <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <KpiCard icon={Package} label="Items registrados" value={resumen.totalItems} tone="brand" onClick={() => onNavigate("items")} />
      <KpiCard icon={Wallet} label="Valor de inventario" value={formatMoneda(resumen.valorTotal)} tone="brand" hint="Total valorizado" />
      <KpiCard icon={AlertOctagon} label="Agotados" value={resumen.agotados} tone="error" hint={resumen.agotados > 0 ? "Requieren reposición" : undefined} onClick={() => onNavigate("items", "agotado")} />
      <KpiCard icon={TrendingDown} label="Stock bajo" value={resumen.stockBajo} tone="warning" hint={resumen.stockBajo > 0 ? "En o bajo el mínimo" : undefined} onClick={() => onNavigate("items", "bajo")} />
    </div>
  );
}

function ValorizadoTab() {
  const { items, loading, loadItems } = useInventario();
  const { toast } = useAlert();
  const [subestacion, setSubestacion] = useState("");
  const [direccion, setDireccion] = useState("");
  const [vdesde, setVdesde] = useState("");
  const [vhasta, setVhasta] = useState("");
  const [firmasParams, setFirmasParams] = useState<ParametroSistema[]>([]);
  const [printOpen, setPrintOpen] = useState(false);
  const [printingValorizado, setPrintingValorizado] = useState(false);
  const [printRows, setPrintRows] = useState<InventarioCentralPrintRow[]>([]);
  const [printTitulo, setPrintTitulo] = useState("");
  const [printAnio, setPrintAnio] = useState(new Date().getFullYear());
  const [printFirmas, setPrintFirmas] = useState<FirmaOficial[]>([]);

  const cargarValorizado = useCallback(
    (desde?: string, hasta?: string) => {
      loadItems({ pagina: 1, tamanio: 100, desde: desde || undefined, hasta: hasta || undefined });
    },
    [loadItems]
  );

  useEffect(() => {
    cargarValorizado();
    getParametros()
      .then((params) => {
        setSubestacion(params.find((p) => p.clave === "NOMBRE_SUBESTACION")?.valor ?? "");
        setDireccion(params.find((p) => p.clave === "DIRECCION")?.valor ?? "");
        setFirmasParams(params);
      })
      .catch(() => {
        setSubestacion("");
        setDireccion("");
        setFirmasParams([]);
      });
  }, [cargarValorizado]);

  useEffect(() => {
    cargarValorizado(vdesde, vhasta);
  }, [vdesde, vhasta, cargarValorizado]);

  useDataChanged("inventario", () => {
    cargarValorizado(vdesde, vhasta);
  });

  function aplicarSeisMeses() {
    const hoy = new Date();
    const desdeDate = new Date(hoy.getFullYear(), hoy.getMonth() - 6, hoy.getDate());
    const toISO = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    setVdesde(toISO(desdeDate));
    setVhasta(toISO(hoy));
  }

  const grupos = useMemo(() => {
    const map = new Map<string, { categoria: string; items: InventarioItem[]; subtotal: number }>();
    for (const it of items) {
      const key = it.categoriaNombre || "Sin categoría";
      let g = map.get(key);
      if (!g) {
        g = { categoria: key, items: [], subtotal: 0 };
        map.set(key, g);
      }
      g.items.push(it);
      g.subtotal += Number(it.total) || 0;
    }
    return Array.from(map.values()).sort((a, b) => b.subtotal - a.subtotal);
  }, [items]);

  const totalGeneral = useMemo(() => grupos.reduce((acc, g) => acc + g.subtotal, 0), [grupos]);

  async function handleImprimirValorizado() {
    if (printingValorizado) return;
    setPrintingValorizado(true);
    try {
      const [res, params] = await Promise.all([
        inventarioService.getItems({
          pagina: 1,
          tamanio: 1000,
          desde: vdesde || undefined,
          hasta: vhasta || undefined,
        }),
        getParametros().catch((): ParametroSistema[] => []),
      ]);
      const anio = anioDesdeFiltros(vdesde, vhasta);
      setPrintRows(
        res.items.map((it) => ({
          subestacion: it.subestacion ?? "33",
          codigo: it.codigoBarras ?? "—",
          descripcion: it.nombre,
          valor: Number(it.total) || 0,
        }))
      );
      setPrintTitulo(
        `Sub estacion 33 de Bomberos Voluntarios San Lucas Toliman, Solola. ${nombrePeriodo(vdesde, vhasta)}`
      );
      setPrintAnio(anio);
      setPrintFirmas(buildFirmasOficiales(params, anio));
      setPrintOpen(true);
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo preparar la impresión del inventario valorizado."));
    } finally {
      setPrintingValorizado(false);
    }
  }

  function handleExport() {
    const headers = ["Código", "Cantidad", "Descripción", "Valor Unitario", "Total", "Activo/Baja", "Adquisición", "Central", "Ubicación", "Categoría"];
    const rows: (string | number)[][] = [];
    for (const g of grupos) {
      for (const it of g.items) {
        rows.push([
          it.codigoBarras ?? "",
          it.stockActual,
          it.nombre,
          Number(it.valorUnitario) || 0,
          Number(it.total) || 0,
          it.estado ?? "Activo",
          (it.origen ?? "") === "Donado" ? "x" : "",
          it.esCentral ? "x" : "",
          it.ubicacion ?? "",
          g.categoria,
        ]);
      }
      rows.push(["", "", `Subtotal ${g.categoria}`, "", g.subtotal, "", "", "", "", ""]);
    }
    rows.push(["", "", "TOTAL GENERAL", "", totalGeneral, "", "", "", "", ""]);
    descargarCsv(`inventario_valorizado_${guatemalaTodayISO()}.csv`, toCsv(headers, rows));
  }

  if (loading && items.length === 0) {
    return (
      <div className="flex flex-col gap-2">
        {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-bold" style={{ fontFamily: "Manrope, sans-serif", color: "var(--text-1)" }}>
            {subestacion || "Inventario"} — Inventario Valorizado
          </h2>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>
            {direccion || "—"} · Generado el {new Date().toLocaleDateString("es-GT", { dateStyle: "long" })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <DateFilterInput
              value={vdesde}
              onChange={(v) => setVdesde(v)}
              title="Desde"
            />
            <span style={{ color: "var(--text-3)" }}>—</span>
            <DateFilterInput
              value={vhasta}
              onChange={(v) => setVhasta(v)}
              title="Hasta"
              align="right"
            />
            <Button variant="outline" size="sm" onClick={aplicarSeisMeses}>
              <CalendarDays className="size-4" /> 6 meses
            </Button>
          </div>
          <Button variant="brand-outline" onClick={handleExport}>
            <Download className="size-4" /> Exportar CSV
          </Button>
          <Button variant="brand" onClick={() => void handleImprimirValorizado()} disabled={printingValorizado}>
            <Printer className="size-4" /> {printingValorizado ? "Preparando..." : "Imprimir"}
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border)", background: "var(--bg-card)", boxShadow: "var(--shadow)" }}>
        <table className="w-full text-sm">
          <thead>
            <tr style={{ background: "var(--bg-hover)", color: "var(--text-3)" }}>
              <th className="px-3 py-2 text-left font-semibold">Código</th>
              <th className="px-3 py-2 text-center font-semibold">Cant.</th>
              <th className="px-3 py-2 text-left font-semibold">Descripción</th>
              <th className="px-3 py-2 text-right font-semibold">Valor Unit.</th>
              <th className="px-3 py-2 text-right font-semibold">Total</th>
              <th className="px-3 py-2 text-center font-semibold">Activo/Baja</th>
              <th className="px-3 py-2 text-center font-semibold">Adquisición</th>
              <th className="px-3 py-2 text-center font-semibold">Central</th>
              <th className="px-3 py-2 text-left font-semibold">Ubicación</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.categoria}>
                <tr>
                  <td colSpan={9} className="px-3 pt-4 pb-1 text-xs font-bold uppercase tracking-[0.06em]" style={{ color: "var(--brand-600)" }}>
                    {g.categoria}
                  </td>
                </tr>
                {g.items.map((it) => (
                  <tr key={it.itemId} className="border-t" style={{ borderColor: "var(--border)" }}>
                    <td className="px-3 py-2 font-mono" style={{ color: "var(--text-2)" }}>{it.codigoBarras || "—"}</td>
                    <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{it.stockActual}</td>
                    <td className="px-3 py-2" style={{ color: "var(--text-1)" }}>{it.nombre}</td>
                    <td className="px-3 py-2 text-right" style={{ color: "var(--text-2)" }}>{formatMoneda(it.valorUnitario)}</td>
                    <td className="px-3 py-2 text-right font-semibold" style={{ color: "var(--text-1)" }}>{formatMoneda(it.total)}</td>
                    <td className="px-3 py-2 text-center">
                      <Badge variant={(it.estado ?? "Activo") === "Baja" ? "error" : "success"} size="sm">{it.estado ?? "Activo"}</Badge>
                    </td>
                    <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{(it.origen ?? "") === "Donado" ? "x" : ""}</td>
                    <td className="px-3 py-2 text-center" style={{ color: "var(--text-2)" }}>{it.esCentral ? "x" : ""}</td>
                    <td className="px-3 py-2" style={{ color: "var(--text-2)" }}>{it.ubicacion || "—"}</td>
                  </tr>
                ))}
                <tr className="border-t" style={{ borderColor: "var(--border)", background: "var(--bg-hover)" }}>
                  <td colSpan={4} className="px-3 py-2 text-right text-xs font-bold" style={{ color: "var(--text-3)" }}>
                    Subtotal
                  </td>
                  <td className="px-3 py-2 text-right font-bold" style={{ color: "var(--text-1)" }}>{formatMoneda(g.subtotal)}</td>
                  <td colSpan={4} />
                </tr>
              </Fragment>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2" style={{ borderColor: "var(--brand-500)" }}>
              <td colSpan={4} className="px-3 py-3 text-right font-bold uppercase" style={{ color: "var(--text-1)" }}>
                Total de Inventario
              </td>
              <td className="px-3 py-3 text-right text-base font-extrabold" style={{ color: "var(--brand-600)" }}>
                {formatMoneda(totalGeneral)}
              </td>
              <td colSpan={4} />
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="mt-4 rounded-2xl border p-4" style={{ borderColor: "var(--border)", background: "var(--bg-card)", boxShadow: "var(--shadow)" }}>
        <div className="mb-3 text-xs font-bold uppercase tracking-[0.08em]" style={{ color: "var(--text-3)" }}>
          Resumen por categoría
        </div>
        <div className="flex flex-col divide-y" style={{ borderColor: "var(--border)" }}>
          {grupos.map((g) => (
            <div key={`res-${g.categoria}`} className="flex items-center justify-between gap-3 py-2">
              <span className="text-sm" style={{ color: "var(--text-1)" }}>{g.categoria}</span>
              <span className="text-sm font-semibold" style={{ color: "var(--text-1)" }}>{formatMoneda(g.subtotal)}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between border-t pt-3" style={{ borderColor: "var(--border)" }}>
          <span className="text-sm font-bold uppercase" style={{ color: "var(--text-1)" }}>Total de Inventario</span>
          <span className="text-base font-extrabold" style={{ color: "var(--brand-600)" }}>{formatMoneda(totalGeneral)}</span>
        </div>
      </div>

      <InventarioCentralPrintSheet
        open={printOpen}
        rows={printRows}
        firmas={printFirmas}
        titulo={printTitulo}
        anio={printAnio}
        onClose={() => setPrintOpen(false)}
      />
    </div>
  );
}

export function InventarioPage() {
  const [topTab, setTopTab] = useState<TopTab>("items");
  const [itemsFilter, setItemsFilter] = useState<StockFilter>(null);
  const [focusItemId, setFocusItemId] = useState<number | null>(null);

  function handleNavigate(tab: TopTab, stockFilter?: StockFilter) {
    setTopTab(tab);
    if (tab === "items") setItemsFilter(stockFilter ?? null);
  }

  const handleOpenDraft = useCallback((key: string) => {
    if (key === "inventario.stock.agotado" || key === "inventario.stock.bajo") {
      const f = key === "inventario.stock.agotado" ? "agotado" : "bajo";
      setTopTab("items");
      setItemsFilter(f);
    } else if (key.startsWith("inventario.asignar-equipo")) {
      setTopTab("equipo");
      requestOpenDraft("inventario-equipo", key);
    } else if (key.startsWith("inventario.edit.")) {
      const id = Number(key.slice("inventario.edit.".length));
      if (Number.isFinite(id) && id > 0) {
        setTopTab("items");
        setFocusItemId(id);
      }
    }
  }, []);

  useEffect(() => {
    const pendingKey = consumeDraftOpenRequest("inventario");
    if (pendingKey) handleOpenDraft(pendingKey);
    return subscribeOpenDraft((module, key) => {
      if (module === "inventario") handleOpenDraft(key);
    });
  }, [handleOpenDraft]);

  return (
    <div className="min-h-screen p-4 sm:p-6" style={{ background: "var(--bg-page)", fontFamily: "Inter, sans-serif" }}>
      <div className="mb-6 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ background: "var(--grad-primary)" }}>
          <Package size={20} className="text-white" />
        </div>
        <div>
          <h1 className="text-xl font-bold" style={{ fontFamily: "Manrope, sans-serif", color: "var(--text-1)" }}>Inventario</h1>
          <p className="text-xs" style={{ color: "var(--text-3)" }}>Gestión de insumos, equipos y movimientos de stock</p>
        </div>
      </div>

      <ResumenHeader onNavigate={handleNavigate} />

      <div className="mb-5 flex gap-2 flex-wrap">
        {TOP_TABS.map(({ id, label, Icon }) => {
          const active = id === topTab;
          return (
            <button
              key={id}
              onClick={() => setTopTab(id)}
              className="flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition"
              style={{
                fontFamily: "Manrope, sans-serif",
                background: active ? "var(--grad-primary)" : "var(--bg-card)",
                color: active ? "var(--neutral-0)" : "var(--text-2)",
                boxShadow: active ? "var(--elevation-brand-2)" : "var(--shadow)",
                border: active ? "none" : "1px solid var(--border)",
              }}
            >
              <Icon size={16} />
              {label}
            </button>
          );
        })}
      </div>

      {topTab === "items" && <ItemsTab stockFilter={itemsFilter} onClearStockFilter={() => setItemsFilter(null)} focusItemId={focusItemId} />}
      {topTab === "valorizado" && <ValorizadoTab />}
      {topTab === "equipo" && <EquipoUnidadesPage />}
      {topTab === "servicio" && <ServicioInsumosPage />}
    </div>
  );
}
