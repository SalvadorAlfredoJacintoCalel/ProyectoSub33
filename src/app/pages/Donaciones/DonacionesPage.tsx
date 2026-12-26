import { useState, useEffect, useRef, useMemo, useCallback, type ReactNode } from "react";
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  AlertTriangle,
  DollarSign,
  Package,
  Gift,
  BookOpen,
  List,
  Printer,
  RotateCcw,
  CheckCircle2,
} from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { DraftBanner } from "@/app/components/ui/DraftBanner";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { readDraftValue } from "@/services/drafts/draftRegistry";
import { consumeDraftOpenRequest, subscribeOpenDraft, requestOpenDraft } from "@/services/drafts/draftOpenRequest";
import { Drawer } from "@/app/components/ui/drawer";
import { FiltroEliminados } from "@/app/components/ui/FiltroEliminados";
import { Modal } from "@/app/components/ui/modal";
import { Badge } from "@/app/components/ui/badge";
import { Button } from "@/app/components/ui/button";
import { DataTable, type DataTableColumn } from "@/app/components/ui/data-table";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { useDonaciones } from "@/hooks/useDonaciones";
import { useDataChanged } from "@/hooks/useDataChanged";
import { usePermisos } from "@/hooks/usePermisos";
import { donacionService } from "@/services/donacionService";
import { useAuth } from "@/context/AuthContext";
import { LibroDonacionesTab } from "./LibroDonacionesTab";
import { SolicitarEdicionModal } from "@/app/components/SolicitarEdicionModal";
import { estadoSolicitudActiva, solicitudEdicionService, useSolicitudesEdicion } from "@/services/solicitudEdicionService";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import {
  RegistroActivoDonacionForm,
  emptyRegistroActivo,
  type OrigenRecepcion,
  type RegistroActivoDonacionValue,
} from "./RegistroActivoDonacionForm";
import { getParametros, type ParametroSistema } from "@/services/configuracionService";
import { buildFirmasOficiales, type FirmaOficial } from "@/app/components/print/firmasOficiales";
import { InventarioCentralPrintSheet, type InventarioCentralPrintRow } from "@/app/components/print/InventarioCentralPrintSheet";
import { PrintSheetHost } from "@/app/components/print/PrintSheetHost";
import type { PrintListState } from "@/app/components/print/usePrintList";
import { PrintDetailHost } from "@/app/components/print/PrintDetailHost";
import { usePrintDetail } from "@/app/components/print/usePrintDetail";
import type { Donacion, DonacionCreate, DonacionUpdate } from "@/types/donacion";

const RED = "var(--red)";
const PAGE_SIZE = 8;

type OrigenFiltro = "" | "Central" | "Civil";

function formatQ(n: number): string {
  return "Q " + n.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function generarRecibo(): string {
  const now = new Date();
  const seq = Math.floor(Math.random() * 9000) + 1000;
  return `REC-${now.getFullYear()}-${String(seq).padStart(4, "0")}`;
}

function origenDe(d: Donacion): "Central" | "Civil" {
  return d.origenRecepcion === "Civil" ? "Civil" : "Central";
}

function descripcionActivo(d: Donacion): string {
  const materiales = d.materiales?.map((m) => m.descripcion).join(", ") ?? "";
  return materiales || d.descripcion || "—";
}

function codigoLectorUsb(d: Donacion): string {
  const codigos = d.materiales
    ?.map((m) => m.codigoBarras?.trim())
    .filter((codigo): codigo is string => Boolean(codigo)) ?? [];
  if (codigos.length > 0) return codigos.join(", ");
  if (origenDe(d) === "Central") return d.noRecibo?.trim() ?? "";
  return "";
}

function referenciaVisible(d: Donacion): string {
  if (origenDe(d) === "Civil") return d.noRecibo?.trim() || "Sin código";
  return codigoLectorUsb(d) || "Sin código";
}

function codigoParaImpresion(d: Donacion): string {
  if (origenDe(d) === "Civil") return d.noRecibo?.trim() || "—";
  return codigoLectorUsb(d) || "—";
}

const MESES_PERIODO = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function fechaFiltro(valor: string): Date | null {
  if (!valor) return null;
  const fecha = new Date(`${valor}T00:00:00`);
  return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function periodoAdquisiciones(desde: string, hasta: string): string {
  const d1 = fechaFiltro(desde);
  const d2 = fechaFiltro(hasta);
  if (d1 && d2) {
    const m1 = MESES_PERIODO[d1.getMonth()];
    const m2 = MESES_PERIODO[d2.getMonth()];
    const y1 = d1.getFullYear();
    const y2 = d2.getFullYear();
    if (m1 === m2 && y1 === y2) return `${m1} ${y1}`;
    if (y1 === y2) return `${m1} - ${m2} ${y2}`;
    return `${m1} ${y1} - ${m2} ${y2}`;
  }
  if (d1) return `${MESES_PERIODO[d1.getMonth()]} ${d1.getFullYear()}`;
  if (d2) return `${MESES_PERIODO[d2.getMonth()]} ${d2.getFullYear()}`;
  return `Año ${new Date().getFullYear()}`;
}

function anioAdquisiciones(desde: string, hasta: string): number {
  const fecha = fechaFiltro(hasta) ?? fechaFiltro(desde);
  return fecha ? fecha.getFullYear() : new Date().getFullYear();
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function KpiCard({ label, value, color, icon }: { label: string; value: string; color: string; icon: ReactNode }) {
  return (
    <div
      style={{
        background: "var(--bg-card)", borderRadius: 16, boxShadow: "0 1px 4px rgba(0,0,0,0.06)",
        border: "1px solid rgba(0,0,0,0.05)", padding: "20px 24px", display: "flex",
        alignItems: "center", gap: 16, flex: 1, minWidth: 180,
        transition: "transform 0.15s ease, box-shadow 0.15s ease",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; e.currentTarget.style.boxShadow = "0 8px 24px rgba(0,0,0,0.12)"; }}
      onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.boxShadow = "0 1px 4px rgba(0,0,0,0.06)"; }}
    >
      <div style={{ width: 44, height: 44, borderRadius: 12, background: color + "18", display: "flex", alignItems: "center", justifyContent: "center", color, flexShrink: 0 }}>
        {icon}
      </div>
      <div>
        <div className="tabular-nums" style={{ fontSize: 22, fontWeight: 700, fontFamily: "Manrope, sans-serif", color: "var(--neutral-900)" }}>{value}</div>
        <div style={{ fontSize: 13, color: "var(--text-2)", fontFamily: "Inter, sans-serif", marginTop: 2 }}>{label}</div>
      </div>
    </div>
  );
}

function OrigenBadge({ donacion }: { donacion: Donacion }) {
  const origen = origenDe(donacion);
  return <Badge variant={origen === "Civil" ? "warning" : "info"}>{origen}</Badge>;
}

// ─── Detail Modal ─────────────────────────────────────────────────────────────

function DField({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.07em", color: "var(--text-3)" }}>{label}</span>
      <span style={{ fontSize: 14, fontWeight: 500, color: "var(--text-1)" }}>{value ?? "—"}</span>
    </div>
  );
}

function DetailModal({ donacion, onClose, onEdit, onReactivar }: { donacion: Donacion; onClose: () => void; onEdit?: () => void; onReactivar?: () => void }) {
  const { user } = useAuth();
  const impresoPor = (user?.name || user?.username || "Usuario").trim();
  const printDetail = usePrintDetail({
    titulo: "Detalle de Adquisición",
    impresoPor,
    buildCampos: () => {
      const campos = [
        { label: "Fecha", value: donacion.fecha ? donacion.fecha.split("T")[0] : "—" },
        { label: origenDe(donacion) === "Central" ? "Código de barras" : "No. Recibo", value: referenciaVisible(donacion) },
        { label: "Donante", value: donacion.donante },
        { label: "Teléfono", value: donacion.telefono ?? "—" },
        { label: "Sub.", value: donacion.subestacion ?? "33" },
        { label: "Origen", value: origenDe(donacion) },
      ];
      if (donacion.materiales && donacion.materiales.length > 0) {
        campos.push({
          label: "Activo donado",
          value: donacion.materiales.map((m) => `${m.descripcion} (${m.cantidad} × ${formatQ(m.valorEstimado)})`).join("\n"),
        });
      }
      campos.push({ label: "Valor total", value: formatQ(donacion.monto) });
      return campos;
    },
  });

  const contenido = (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="grid grid-cols-1 sm:grid-cols-2" style={{ gap: "14px 24px" }}>
        <DField label="Fecha" value={donacion.fecha ? donacion.fecha.split("T")[0] : "—"} />
        <DField label={origenDe(donacion) === "Central" ? "Código de barras" : "No. Recibo"} value={referenciaVisible(donacion)} />
        <DField label="Donante" value={donacion.donante} />
        <DField label="Teléfono" value={donacion.telefono ?? "—"} />
        <DField label="Sub." value={donacion.subestacion ?? "33"} />
        <DField label="Origen" value={origenDe(donacion)} />
        <DField label="Valor total" value={formatQ(donacion.monto)} />
      </div>
      {donacion.materiales && donacion.materiales.length > 0 && (
        <div>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-2)", marginBottom: 8 }}>Artículos donados</div>
          <div className="overflow-x-auto" style={{ border: "1px solid var(--border)", borderRadius: 10 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, fontFamily: "Inter, sans-serif" }}>
              <thead>
                <tr style={{ background: "var(--bg-input)" }}>
                  <th style={{ padding: "8px 12px", textAlign: "left", color: "var(--text-2)", fontWeight: 600 }}>Descripción</th>
                  <th style={{ padding: "8px 12px", textAlign: "center", color: "var(--text-2)", fontWeight: 600 }}>Cant.</th>
                  <th style={{ padding: "8px 12px", textAlign: "right", color: "var(--text-2)", fontWeight: 600 }}>Valor Est.</th>
                </tr>
              </thead>
              <tbody>
                {donacion.materiales.map((m, i) => (
                  <tr key={i} style={{ borderTop: "1px solid var(--border)" }}>
                    <td style={{ padding: "8px 12px", color: "var(--text-1)" }}>{m.descripcion}</td>
                    <td style={{ padding: "8px 12px", textAlign: "center", color: "var(--text-1)" }}>{m.cantidad}</td>
                    <td style={{ padding: "8px 12px", textAlign: "right", color: "var(--text-1)" }}>{formatQ(m.valorEstimado)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ textAlign: "right", marginTop: 8, fontWeight: 700, fontSize: 13, color: "var(--text-1)", fontFamily: "Inter, sans-serif" }}>
            Valor total: {formatQ(donacion.monto)}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        side="right"
        size="lg"
        title={donacion.donante}
        icon={<Gift className="size-6" />}
        statusBadge={<Badge variant="info" dot>Material</Badge>}
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button variant="outline" onClick={() => void printDetail.print()}>
              <Printer size={15} /> Imprimir
            </Button>
            {onReactivar && (
              <Button variant="brand" onClick={onReactivar}>
                <RotateCcw className="size-4" /> Reactivar
              </Button>
            )}
            {onEdit && (
              <Button variant="brand" onClick={onEdit}>
                <Pencil className="size-4" /> Editar
              </Button>
            )}
          </div>
        }
      >
        {contenido}
      </Drawer>

      <PrintDetailHost
        titulo={printDetail.titulo}
        impresoPor={printDetail.impresoPor}
        state={printDetail.state}
      />
    </>
  );
}

// ─── Nueva / Edit Adquisición Modal ───────────────────────────────────────────────

type DonacionForm = RegistroActivoDonacionValue;

function emptyForm(mode: OrigenRecepcion = "Central"): DonacionForm {
  return emptyRegistroActivo(mode);
}

function donacionToForm(d: Donacion): DonacionForm {
  const material = d.materiales?.[0];
  return {
    subestacion: d.subestacion ?? "33",
    codigo: material?.codigoBarras ?? "",
    fecha: d.fecha ? d.fecha.split("T")[0] : emptyRegistroActivo().fecha,
    descripcion: material?.descripcion ?? d.descripcion ?? "",
    cantidad: material?.cantidad ?? 1,
    valorUnitario: material?.valorEstimado ?? d.monto ?? 0,
    origenRecepcion: origenDe(d),
    donante: origenDe(d) === "Civil" ? d.donante : "",
    telefono: d.telefono ?? "",
    noRecibo: d.noRecibo ?? "",
  };
}

function DonacionModal({
  mode,
  initial,
  entityId,
  onSave,
  onClose,
  onDelete,
  saving,
}: {
  mode: OrigenRecepcion;
  initial: DonacionForm;
  entityId?: number | null;
  onSave: (f: DonacionForm) => Promise<boolean> | boolean;
  onClose: () => void;
  onDelete?: () => void;
  saving?: boolean;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState<DonacionForm>(initial);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const baselineRef = useRef<DonacionForm>(initial);
  const isEditing = entityId != null;
  const draftKey = isEditing ? `donacion.edit.${entityId}` : `donacion.create.${mode.toLowerCase()}`;
  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(baselineRef.current),
    [form]
  );
  const { draft, online, save, clear } = useFormDraft<DonacionForm>(draftKey, {
    module: "donaciones",
    label: isEditing ? "Editar adquisición" : `Nueva adquisición ${mode.toLowerCase()}`,
    entityId: isEditing ? String(entityId) : null,
    username: user?.username ?? null,
    dirty,
  });

  useEffect(() => {
    const saved = readDraftValue<DonacionForm>(draftKey);
    if (saved) setForm(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  useEffect(() => {
    if (!dirty) {
      clear();
      return;
    }
    save(form);
  }, [form, dirty, save, clear]);

  async function handleSubmit(activo: RegistroActivoDonacionValue) {
    const ok = await onSave(activo);
    if (ok !== false) clear();
    return ok;
  }

  function handleCancel() {
    clear();
    onClose();
  }

  return (
    <Modal
      open
      onClose={handleCancel}
      size="xl"
      variant="glass"
      title={isEditing ? "Editar Adquisición" : `Nueva Adquisición ${mode}`}
      icon={<Gift className="size-6" />}
      className="before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-[var(--grad-primary)]"
    >
      <div className="mb-4"><DraftBanner draft={draft} online={online} onDiscard={clear} /></div>

      {confirmDelete && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border p-3 text-sm" style={{ borderColor: "var(--brand-300)", background: "var(--brand-100)", color: "var(--brand-700)" }}>
          <AlertTriangle size={16} className="shrink-0" style={{ color: "var(--brand-600)" }} />
          <span className="flex-1">¿Eliminar esta adquisición? Esta acción no se puede deshacer.</span>
          <Button variant="brand-outline" size="sm" onClick={() => setConfirmDelete(false)}>No</Button>
          <Button variant="brand" size="sm" onClick={onDelete}>Sí, eliminar</Button>
        </div>
      )}

      <RegistroActivoDonacionForm
        mode={mode}
        value={form}
        onChange={setForm}
        onSubmit={handleSubmit}
        onCancel={handleCancel}
        saving={saving}
        ignoreCodigo={isEditing ? initial.codigo : undefined}
        allowOrigenChange={isEditing}
        submitLabel={isEditing ? "Guardar Cambios" : "Registrar Adquisición"}
        cancelLabel="Cancelar"
      />

      {isEditing && onDelete && !confirmDelete && (
        <div className="mt-4 flex justify-start">
          <Button variant="brand-outline" onClick={() => setConfirmDelete(true)}>
            <Trash2 className="size-4" /> Eliminar adquisición
          </Button>
        </div>
      )}
    </Modal>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function DonacionesPage() {
  const { donaciones, paginacion, loading, loadDonaciones, createDonacion, updateDonacion, deleteDonacion } = useDonaciones();
  const { alert, toast } = useAlert();
  const { user } = useAuth();
  const { donaciones: permisosDonaciones, isAdmin, puedeImprimir } = usePermisos();
  const { solicitudes: solicitudesEdicion } = useSolicitudesEdicion();
  const submitLock = useSubmitLock();
  const puedeEliminar = isAdmin || permisosDonaciones.eliminar;

  const [search, setSearch] = useState("");
  const [origenFilter, setOrigenFilter] = useState<OrigenFiltro>("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [page, setPage] = useState(1);
  const [vista, setVista] = useState<"registros" | "libro">("registros");
  const [mostrarEliminados, setMostrarEliminados] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [newMode, setNewMode] = useState<OrigenRecepcion>("Central");
  const [editTarget, setEditTarget] = useState<Donacion | null>(null);
  const [viewTarget, setViewTarget] = useState<Donacion | null>(null);
  const [solicitudTarget, setSolicitudTarget] = useState<Donacion | null>(null);
  const [saving, setSaving] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printOpen, setPrintOpen] = useState(false);
  const [printRows, setPrintRows] = useState<InventarioCentralPrintRow[]>([]);
  const [printTitulo, setPrintTitulo] = useState("");
  const [printAnio, setPrintAnio] = useState(new Date().getFullYear());
  const [printFirmas, setPrintFirmas] = useState<FirmaOficial[]>([]);
  const [printingCivil, setPrintingCivil] = useState(false);
  const [civilPrint, setCivilPrint] = useState<PrintListState | null>(null);
  const [civilFirmas, setCivilFirmas] = useState<FirmaOficial[]>([]);

  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  const handleOpenDraft = useCallback(
    async (key: string) => {
      if (key.startsWith("libro-donaciones.")) {
        setVista("libro");
        requestOpenDraft("libro-donaciones", key);
        return;
      }
      if (key.startsWith("donacion.create")) {
        setEditTarget(null);
        setNewMode(key.toLowerCase().endsWith(".civil") ? "Civil" : "Central");
        setVista("registros");
        setShowForm(true);
        return;
      }
      if (!key.startsWith("donacion.edit.")) return;
      const id = Number(key.slice("donacion.edit.".length));
      if (!Number.isFinite(id) || id <= 0) return;
      const existing = donaciones.find((d) => d.donacionId === id);
      setVista("registros");
      if (existing) {
        setEditTarget(existing);
        setShowForm(true);
        return;
      }
      try {
        const data = await donacionService.getDonacionById(id);
        setEditTarget(data);
        setShowForm(true);
      } catch (err) {
        toast.error(getErrorMessage(err, "No se pudo abrir la adquisición del borrador. Puede haber sido eliminada."));
      }
    },
    [donaciones, toast]
  );

  useEffect(() => {
    const pendingKey = consumeDraftOpenRequest("donaciones");
    if (pendingKey) void handleOpenDraft(pendingKey);
    return subscribeOpenDraft((module, key) => {
      if (module === "donaciones") void handleOpenDraft(key);
    });
  }, [handleOpenDraft]);

  async function handleImprimirCentral() {
    if (printing) return;
    setPrinting(true);
    try {
      const [res, params] = await Promise.all([
        donacionService.getDonaciones({
          pagina: 1,
          tamanio: 1000,
          busqueda: search || undefined,
          origen: "Central",
          desde: desde || undefined,
          hasta: hasta || undefined,
          incluirEliminados: mostrarEliminados || undefined,
        }),
        getParametros().catch((): ParametroSistema[] => []),
      ]);
      const anio = anioAdquisiciones(desde, hasta);
      setPrintRows(
        res.items.map((d) => ({
          subestacion: d.subestacion?.trim() || "33",
          codigo: codigoParaImpresion(d),
          descripcion: descripcionActivo(d),
          valor: Number(d.monto) || 0,
        }))
      );
      setPrintTitulo(
        `Sub estacion 33 de Bomberos Voluntarios San Lucas Toliman, Solola. ${periodoAdquisiciones(desde, hasta)}`
      );
      setPrintAnio(anio);
      setPrintFirmas(buildFirmasOficiales(params, anio));
      setPrintOpen(true);
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo preparar la impresión central."));
    } finally {
      setPrinting(false);
    }
  }

  async function handleImprimirCivil() {
    if (printingCivil) return;
    setPrintingCivil(true);
    try {
      const [res, params] = await Promise.all([
        donacionService.getDonaciones({
          pagina: 1,
          tamanio: 1000,
          busqueda: search || undefined,
          origen: "Civil",
          desde: desde || undefined,
          hasta: hasta || undefined,
          incluirEliminados: mostrarEliminados || undefined,
        }),
        getParametros().catch((): ParametroSistema[] => []),
      ]);
      const anio = anioAdquisiciones(desde, hasta);
      setCivilFirmas(buildFirmasOficiales(params, anio));
      setCivilPrint({
        columnas: ["Fecha", "No. Recibo", "Donante", "Activo", "Valor"],
        filas: res.items.map((d) => [
          d.fecha ? d.fecha.split("T")[0] : "—",
          d.noRecibo?.trim() || "—",
          d.donante || "—",
          descripcionActivo(d),
          formatQ(d.monto),
        ]),
        total: res.items.length,
      });
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo preparar la impresión civil."));
    } finally {
      setPrintingCivil(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      loadDonaciones({
        pagina: page,
        tamanio: PAGE_SIZE,
        busqueda: search || undefined,
        origen: origenFilter || undefined,
        desde: desde || undefined,
        hasta: hasta || undefined,
        incluirEliminados: mostrarEliminados,
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search, origenFilter, desde, hasta, page, mostrarEliminados, loadDonaciones]);

  useDataChanged("donaciones", () => {
    loadDonaciones({
      pagina: page,
      tamanio: PAGE_SIZE,
      busqueda: search || undefined,
      origen: origenFilter || undefined,
      desde: desde || undefined,
      hasta: hasta || undefined,
      incluirEliminados: mostrarEliminados,
    });
  });

  const totalItems = paginacion?.totalItems ?? 0;
  const totalPages = Math.max(1, paginacion?.totalPaginas ?? 1);

  async function handleSave(form: DonacionForm): Promise<boolean> {
    const edicionAutorizada = editTarget
      ? estadoSolicitudActiva(solicitudesEdicion, "donaciones", editTarget.donacionId) === "Aprobada"
      : false;
    if (editTarget && !permisosDonaciones.editar && !edicionAutorizada) {
      toast.warning("Solo los administradores pueden modificar adquisiciones registradas.");
      return false;
    }
    if (!editTarget && !permisosDonaciones.registrar) {
      toast.warning("No tienes permiso para registrar donaciones.");
      return false;
    }

    const civil = form.origenRecepcion === "Civil";
    const donante = civil ? form.donante.trim() : "Central";
    if (!donante) {
      toast.warning("El donante es obligatorio para el origen Civil.");
      return false;
    }

    const monto = civil
      ? (Number(form.cantidad) || 0)
      : (Number(form.cantidad) || 0) * (Number(form.valorUnitario) || 0);
    const noRecibo = civil ? (form.noRecibo.trim() || generarRecibo()) : (form.noRecibo.trim() || form.codigo.trim());
    const materiales = [
      {
        descripcion: form.descripcion,
        cantidad: Number(form.cantidad) || 1,
        valorEstimado: civil ? 0 : Number(form.valorUnitario) || 0,
        codigoBarras: civil ? undefined : form.codigo || undefined,
      },
    ];

    if (!submitLock.tryLock()) return false;
    setSaving(true);
    try {
      if (editTarget) {
        const dto: DonacionUpdate = {
          tipo: "Material",
          donante,
          telefono: form.telefono || undefined,
          fecha: form.fecha,
          noRecibo,
          descripcion: form.descripcion,
          estado: "Confirmado",
          monto,
          subestacion: "33",
          origenRecepcion: form.origenRecepcion,
          materiales,
        };
        await updateDonacion(editTarget.donacionId, dto);
        if (edicionAutorizada) {
          await solicitudEdicionService.consumir("donaciones", editTarget.donacionId);
          emitDataChanged("notificaciones", "solicitudes");
        }
        toast.success("Adquisición actualizada correctamente");
      } else {
        const dto: DonacionCreate = {
          tipo: "Material",
          donante,
          telefono: form.telefono || undefined,
          fecha: form.fecha,
          noRecibo,
          descripcion: form.descripcion,
          estado: "Confirmado",
          monto,
          subestacion: "33",
          origenRecepcion: form.origenRecepcion,
          materiales,
        };
        await createDonacion(dto);
        toast.success("Adquisición registrada correctamente");
      }
      setShowForm(false);
      setEditTarget(null);
      loadDonaciones({ pagina: page, tamanio: PAGE_SIZE, busqueda: search || undefined, origen: origenFilter || undefined, desde: desde || undefined, hasta: hasta || undefined });
      return true;
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo guardar la adquisición. Revisa los datos e intenta de nuevo."));
      return false;
    } finally {
      setSaving(false);
      submitLock.unlock();
    }
  }

  async function requestDelete(d: Donacion) {
    if (!puedeEliminar) {
      toast.warning("No tienes permiso para eliminar donaciones.");
      return;
    }
    const ok = await alert.confirm(
      "Eliminar Adquisición",
      `¿Está seguro que desea eliminar el recibo ${d.noRecibo} de ${d.donante}? Esta acción no se puede deshacer.`
    );
    if (!ok) return;
    try {
      await deleteDonacion(d.donacionId);
      toast.success("Adquisición eliminada.");
      loadDonaciones({ pagina: page, tamanio: PAGE_SIZE, busqueda: search || undefined, origen: origenFilter || undefined, desde: desde || undefined, hasta: hasta || undefined });
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo eliminar la adquisición. Intenta de nuevo."));
    }
  }

  async function handleDeleteFromModal() {
    if (!editTarget) return;
    if (!puedeEliminar) {
      toast.warning("No tienes permiso para eliminar donaciones.");
      return;
    }
    try {
      await deleteDonacion(editTarget.donacionId);
      toast.success("Adquisición eliminada.");
      setShowForm(false);
      setEditTarget(null);
      loadDonaciones({ pagina: page, tamanio: PAGE_SIZE, busqueda: search || undefined, origen: origenFilter || undefined, desde: desde || undefined, hasta: hasta || undefined });
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo eliminar la adquisición. Intenta de nuevo."));
    }
  }

  async function handleReactivar(d: Donacion) {
    try {
      await donacionService.reactivarDonacion(d.donacionId);
      toast.success("Adquisición reactivada.");
      loadDonaciones({ pagina: page, tamanio: PAGE_SIZE, busqueda: search || undefined, origen: origenFilter || undefined, desde: desde || undefined, hasta: hasta || undefined, incluirEliminados: true });
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo reactivar la adquisición. Intenta de nuevo."));
    }
  }

  const totalDonaciones = donaciones.reduce((s, d) => s + d.monto, 0);
  const totalCentral = donaciones.filter((d) => origenDe(d) === "Central").reduce((s, d) => s + d.monto, 0);
  const totalCivil = donaciones.filter((d) => origenDe(d) === "Civil").reduce((s, d) => s + d.monto, 0);

  const donacionColumns: DataTableColumn<Donacion>[] = [
    {
      key: "fecha",
      header: "Fecha",
      cell: (d) => {
        const fecha = d.fecha ? d.fecha.split("T")[0] : "—";
        return <span className="tabular-nums" title={fecha}>{fecha}</span>;
      },
    },
    {
      key: "noRecibo",
      header: "Referencia",
      className: "max-w-[180px]",
      cell: (d) => {
        const codigo = referenciaVisible(d);
        return (
          <span
            className="block max-w-[170px] truncate font-mono text-xs font-semibold tabular-nums"
            title={codigo}
            style={{ color: "var(--text-1)" }}
          >
            {codigo}
          </span>
        );
      },
    },
    {
      key: "donante",
      header: "Donante",
      className: "max-w-[200px]",
      cell: (d) => (
        <span
          className="block max-w-[200px] truncate font-medium"
          title={d.donante}
          style={{ color: "var(--text-1)" }}
        >
          {d.donante}
        </span>
      ),
    },
    {
      key: "activo",
      header: "Activo",
      className: "max-w-[240px]",
      cell: (d) => {
        const activo = descripcionActivo(d);
        return (
          <span className="block max-w-[220px] truncate" title={activo} style={{ color: "var(--text-1)" }}>
            {activo}
          </span>
        );
      },
    },
    {
      key: "origen",
      header: "Origen",
      cell: (d) => <OrigenBadge donacion={d} />,
    },
    {
      key: "valor",
      header: "Valor",
      headerClassName: "text-right",
      className: "text-right",
      cell: (d) => {
        const valor = formatQ(d.monto);
        return (
          <span className="font-semibold tabular-nums" title={valor} style={{ color: "var(--text-1)" }}>
            {valor}
          </span>
        );
      },
    },
    {
      key: "acciones",
      header: "Acciones",
      headerClassName: "text-center",
      className: "text-center",
      cell: (d) => (
        <div className="flex justify-center gap-1">
          {mostrarEliminados ? (
            puedeEliminar && (
              <button
                title="Reactivar"
                onClick={(e) => { e.stopPropagation(); handleReactivar(d); }}
                className="rounded-lg p-1.5"
                style={{ background: "var(--success-50)", color: "var(--success-700)" }}
              >
                <RotateCcw size={15} />
              </button>
            )
          ) : (
            <>
              {(permisosDonaciones.editar || !isAdmin) && (() => {
                const estado = estadoSolicitudActiva(solicitudesEdicion, "donaciones", d.donacionId);
                if (estado === "Pendiente") {
                  return (
                    <span className="px-1 text-[10px] font-bold" style={{ color: "var(--warning-700)" }}>
                      Solicitud enviada
                    </span>
                  );
                }
                const autorizado = permisosDonaciones.editar || estado === "Aprobada";
                return (
                  <button
                    title={autorizado ? "Editar" : "Solicitar edición"}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (autorizado) {
                        setEditTarget(d);
                        setShowForm(true);
                      } else {
                        setSolicitudTarget(d);
                      }
                    }}
                    className="rounded-lg p-1.5"
                    style={{
                      background: estado === "Aprobada" && !permisosDonaciones.editar ? "var(--success-50)" : "var(--info-50)",
                      color: estado === "Aprobada" && !permisosDonaciones.editar ? "var(--success-700)" : "var(--info-700)",
                    }}
                  >
                    {estado === "Aprobada" && !permisosDonaciones.editar ? <CheckCircle2 size={15} /> : <Pencil size={15} />}
                  </button>
                );
              })()}
              {puedeEliminar && (
                <button
                  title="Eliminar"
                  onClick={(e) => { e.stopPropagation(); requestDelete(d); }}
                  className="rounded-lg p-1.5"
                  style={{ background: "var(--brand-50)", color: RED }}
                >
                  <Trash2 size={15} />
                </button>
              )}
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 sm:px-6 sm:py-7" style={{ background: "var(--bg-hover)", minHeight: "100vh", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontFamily: "Manrope, sans-serif", fontSize: 24, fontWeight: 800, color: "var(--neutral-900)" }}>Adquisiciones</h1>
          <p style={{ margin: "4px 0 0", fontSize: 14, color: "var(--text-2)", fontFamily: "Inter, sans-serif" }}>
            33ª Compañía de Bomberos Voluntarios — Gestión de adquisiciones recibidas
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-xl p-1" style={{ background: "var(--bg-card)", border: "1px solid var(--border)" }}>
            <button
              type="button"
              onClick={() => setVista("registros")}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-all"
              style={{
                background: vista === "registros" ? "var(--brand-600)" : "transparent",
                color: vista === "registros" ? "#fff" : "var(--text-2)",
              }}
            >
              <List size={15} />
              Registros
            </button>
            <button
              type="button"
              onClick={() => { setViewTarget(null); setShowForm(false); setVista("libro"); }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-all"
              style={{
                background: vista === "libro" ? "var(--brand-600)" : "transparent",
                color: vista === "libro" ? "#fff" : "var(--text-2)",
              }}
            >
              <BookOpen size={15} />
              Libro mensual civil
            </button>
          </div>
          {vista === "registros" && puedeImprimir("donaciones") && (
            <>
              <Button variant="outline" onClick={() => void handleImprimirCentral()} disabled={printing}>
                <Printer size={16} /> {printing ? "Preparando..." : "Imprimir Central"}
              </Button>
              <Button variant="outline" onClick={() => void handleImprimirCivil()} disabled={printingCivil}>
                <Printer size={16} /> {printingCivil ? "Preparando..." : "Imprimir Civil"}
              </Button>
            </>
          )}
          {vista === "registros" && permisosDonaciones.registrar && (
            <>
              <Button
                variant="brand"
                onClick={() => { setEditTarget(null); setNewMode("Central"); setShowForm(true); }}
              >
                <Plus size={16} />
                Adquisición Central
              </Button>
              <Button
                variant="brand-outline"
                onClick={() => { setEditTarget(null); setNewMode("Civil"); setShowForm(true); }}
              >
                <Plus size={16} />
                Adquisición Civil
              </Button>
            </>
          )}
        </div>
      </div>

      {vista === "libro" ? (
        <LibroDonacionesTab
          onNuevaCivil={() => {
            setEditTarget(null);
            setNewMode("Civil");
            setShowForm(true);
          }}
        />
      ) : (
        <>
          <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
            <KpiCard label="Total Adquisiciones" value={formatQ(totalDonaciones)} color="#D97706" icon={<DollarSign size={22} />} />
            <KpiCard label="Origen Central" value={formatQ(totalCentral)} color="var(--success-600)" icon={<Package size={22} />} />
            <KpiCard label="Origen Civil" value={formatQ(totalCivil)} color="#1565c0" icon={<Gift size={22} />} />
          </div>

          <DataTable<Donacion>
            columns={donacionColumns}
            data={donaciones}
            getRowKey={(d) => d.donacionId}
            loading={loading}
            serverPagination={{ page, pageSize: PAGE_SIZE, totalItems, totalPages }}
            onPageChange={setPage}
            onRowClick={setViewTarget}
            emptyIcon={Gift}
            emptyTitle="No se encontraron adquisiciones"
            emptyDescription="No hay adquisiciones que coincidan con los filtros actuales."
            toolbar={
              <div className="flex w-full flex-wrap items-center gap-3">
                <div className="relative w-full max-w-[340px]">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-3)" }} />
                  <input
                    className="w-full rounded-lg border py-2 pl-9 pr-3 text-sm outline-none"
                    style={{ borderColor: "var(--neutral-200)", color: "var(--text-1)", background: "var(--bg-input)", fontFamily: "Inter, sans-serif" }}
                    placeholder="Buscar por donante, recibo o descripción…"
                    value={search}
                    onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                  />
                </div>
                <select
                  value={origenFilter}
                  onChange={(e) => { setOrigenFilter(e.target.value as OrigenFiltro); setPage(1); }}
                  className="rounded-lg border px-3 py-2 text-sm outline-none"
                  style={{ borderColor: "var(--neutral-200)", color: "var(--text-1)", background: "var(--bg-input)" }}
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
                </div>
                <FiltroEliminados
                  visible={isAdmin}
                  checked={mostrarEliminados}
                  onChange={(v) => { setMostrarEliminados(v); setPage(1); }}
                  label="Papelera (eliminadas)"
                />
              </div>
            }
          />

        </>
      )}

      {showForm && (
        <DonacionModal
          mode={editTarget ? origenDe(editTarget) : newMode}
          initial={editTarget ? donacionToForm(editTarget) : emptyForm(newMode)}
          entityId={editTarget?.donacionId ?? null}
          onSave={handleSave}
          onClose={() => { setShowForm(false); setEditTarget(null); }}
          onDelete={editTarget && puedeEliminar ? handleDeleteFromModal : undefined}
          saving={saving}
        />
      )}
      {viewTarget && (
        <DetailModal
          donacion={viewTarget}
          onClose={() => setViewTarget(null)}
          onEdit={!mostrarEliminados && (permisosDonaciones.editar || !isAdmin || (viewTarget && estadoSolicitudActiva(solicitudesEdicion, "donaciones", viewTarget.donacionId) === "Aprobada")) ? () => {
            const target = viewTarget;
            setViewTarget(null);
            if (permisosDonaciones.editar || (target && estadoSolicitudActiva(solicitudesEdicion, "donaciones", target.donacionId) === "Aprobada")) {
              setEditTarget(target);
              setShowForm(true);
            } else {
              setSolicitudTarget(target);
            }
          } : undefined}
          onReactivar={mostrarEliminados && puedeEliminar ? () => handleReactivar(viewTarget) : undefined}
        />
      )}

      <SolicitarEdicionModal
        open={solicitudTarget !== null}
        modulo="donaciones"
        entidadId={solicitudTarget?.donacionId ?? 0}
        onClose={() => setSolicitudTarget(null)}
      />

      <InventarioCentralPrintSheet
        open={printOpen}
        rows={printRows}
        firmas={printFirmas}
        titulo={printTitulo}
        anio={printAnio}
        onClose={() => setPrintOpen(false)}
      />

      <PrintSheetHost
        titulo="Reporte de Adquisiciones Civil"
        impresoPor={impresoPor}
        filtros={[
          "Origen: Civil",
          `Periodo: ${periodoAdquisiciones(desde, hasta)}`,
          search && `Búsqueda: "${search}"`,
          mostrarEliminados && "Papelera (eliminadas)",
        ]
          .filter(Boolean)
          .join(" · ")}
        firmas={civilFirmas}
        state={civilPrint}
        onClose={() => setCivilPrint(null)}
      />
    </div>
  );
}
