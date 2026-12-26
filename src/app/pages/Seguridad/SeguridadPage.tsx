import { useState, useEffect, useCallback, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Shield, Lock, Plus, X, Pencil, Trash2, Save, ChevronDown } from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertContext";
import { Button } from "@/app/components/ui/button";
import { DataTable } from "@/app/components/ui/data-table";
import { FiltroEliminados } from "@/app/components/ui/FiltroEliminados";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import {
  getParametros,
  guardarParametros,
  getUsuarios,
  cambiarEstadoUsuario,
  cambiarRolUsuario,
  desbloquearUsuario,
  getRoles,
  getCatalogo,
  crearCatalogo,
  actualizarCatalogo,
  eliminarCatalogo,
  fusionarGasolinera,
  crearHospitalCompleto,
  actualizarHospitalCompleto,
  getInsumos,
  crearInsumo,
  actualizarInsumo,
  eliminarInsumo,
  ApiError,
  type ParametroSistema,
  type UsuarioConfig,
  type RolItem,
  type CatalogoTipo,
  type CatalogoItem,
  type InsumoCatalogo,
} from "../../../services/configuracionService";
import {
  FIRMAS_OFICIALES,
  claveFirmaAnual,
  esClaveFirmaOficial,
  resolverAnioFirmas,
} from "@/app/components/print/firmasOficiales";
import {
  listarPermisosPorUsuario,
  asignarPermisosUsuario,
  getAuditoria,
  type PermisoGranular,
  type ModuloConPermisos,
  type AuditoriaAccion,
} from "@/services/seguridadService";
import { actualizarAccesoSistema } from "../../../services/personalService";
import { emitDataChanged } from "@/services/refresh/dataRefresh";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { focusFirstInvalidField, focusFirstInvalidFieldSoon } from "@/app/components/ui/fieldError";
import { useDataChanged } from "@/hooks/useDataChanged";
import { usePermisos } from "@/hooks/usePermisos";
import { DetalleAuditoriaModal } from "./components/DetalleAuditoriaModal";

const RED = "var(--red)";

const MODULOS_AUDITORIA: { value: string; label: string }[] = [
  { value: "personal", label: "Personal" },
  { value: "emergencias", label: "Emergencias" },
  { value: "inventario", label: "Inventario" },
  { value: "vehiculos", label: "Vehículos" },
  { value: "finanzas", label: "Finanzas" },
  { value: "donaciones", label: "Adquisiciones" },
  { value: "seguridad", label: "Configuración" },
  { value: "configuracion", label: "Catálogos" },
  { value: "reportes", label: "Reportes" },
];

const ACCIONES_AUDITORIA: { value: string; label: string }[] = [
  { value: "Crear", label: "Crear" },
  { value: "Editar", label: "Editar" },
  { value: "Eliminar / Baja", label: "Eliminar / Baja" },
  { value: "Reactivar", label: "Reactivar" },
  { value: "Aprobar", label: "Aprobar" },
];

function accionColor(accion: string): { bg: string; fg: string } {
  const a = accion.toLowerCase();
  if (a.includes("crear") || a === "ingresó") return { bg: "#dcfce7", fg: "#15803d" };
  if (a.includes("editar") || a.includes("actualiz") || a.includes("modific")) return { bg: "#dbeafe", fg: "#1d4ed8" };
  if (a.includes("eliminar") || a.includes("baja")) return { bg: "#fee2e2", fg: "#b91c1c" };
  if (a.includes("reactivar")) return { bg: "#fef3c7", fg: "#b45309" };
  if (a.includes("aprobar")) return { bg: "#ede9fe", fg: "#6d28d9" };
  return { bg: "var(--bg-hover)", fg: "var(--text-2)" };
}

function rolBadge(rol: string | null | undefined): { label: string; bg: string; fg: string } {
  const r = (rol ?? "").toLowerCase();
  if (r.includes("admin")) return { label: "Admin", bg: "#dcfce7", fg: "#15803d" };
  return { label: rol || "Operador", bg: "#e0e7ff", fg: "#3730a3" };
}

function esRegistroVinculado(error: unknown): boolean {
  const e = error as {
    status?: number;
    statusCode?: number;
    message?: string;
    response?: { status?: number; data?: { mensaje?: string; codigo?: string } };
  } | null;
  const status = e?.status ?? e?.statusCode ?? e?.response?.status;
  const mensaje = `${e?.response?.data?.mensaje ?? ""} ${e?.message ?? ""}`.toLowerCase();
  return (
    e?.response?.data?.codigo === "REGISTRO_VINCULADO" ||
    status === 409 ||
    mensaje.includes("vinculad") ||
    mensaje.includes("asociad") ||
    mensaje.includes("23503") ||
    mensaje.includes("foreign key")
  );
}

type UserRole = "admin" | "voluntario" | "secretario";
type Tab = "estacion" | "catalogos" | "usuarios" | "permisos" | "auditoria";
type CatalogoVista = CatalogoTipo | "insumos";
type AlertType = "success" | "warning" | "error";

const PARAMETROS_PREDEFINIDOS: { clave: string; label: string; required: boolean }[] = [
  { clave: "NOMBRE_SUBESTACION", label: "Nombre de la Subestación", required: true },
  { clave: "TELEFONO", label: "Teléfono", required: true },
  { clave: "DIRECCION", label: "Dirección", required: true },
  { clave: "COMANDANTE", label: "Comandante", required: true },
];

const CATALOGOS_OPCIONES: { key: CatalogoVista; label: string }[] = [
  { key: "rangos", label: "Rangos" },
  { key: "tipos-emergencia", label: "Tipos de Servicio" },
  { key: "hospitales", label: "Hospitales" },
  { key: "insumos", label: "Insumos médicos" },
  { key: "tipos-asistencia", label: "Tipos de Asistencia" },
  { key: "tipos-unidad", label: "Tipos de Unidad" },
  { key: "roles-servicio", label: "Roles de Servicio" },
  { key: "tipos-mantenimiento", label: "Tipos de Mantenimiento" },
  { key: "gasolineras", label: "Gasolineras" },
  { key: "estados-entrega", label: "Estados de Entrega Hospital" },
];

const CATALOGOS_COMPLEJOS: Record<string, { fields: { name: string; label: string; type: string; required?: boolean }[] }> = {
  hospitales: {
    fields: [
      { name: "nombre", label: "Nombre", type: "text", required: true },
      { name: "direccion", label: "Dirección", type: "text" },
      { name: "telefono", label: "Teléfono", type: "text" },
    ],
  },
};

function CheckboxIndeterminado({
  checked,
  indeterminate,
  onChange,
  className,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (v: boolean) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.indeterminate = indeterminate && !checked;
    }
  }, [indeterminate, checked]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      className={className}
    />
  );
}

function AccessDenied() {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg-page)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ background: "var(--bg-card)", borderRadius: 24, padding: "48px 40px", textAlign: "center", maxWidth: 400, width: "100%", boxShadow: "var(--shadow)", border: "1px solid var(--border)" }}>
        <div style={{ width: 72, height: 72, borderRadius: "50%", background: "var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
          <Lock size={34} color={RED} />
        </div>
        <h2 style={{ fontFamily: "Manrope, sans-serif", fontWeight: 800, fontSize: 22, color: "var(--text-1)", margin: "0 0 10px" }}>
          Acceso Restringido
        </h2>
        <p style={{ fontFamily: "Inter, sans-serif", fontSize: 14, color: "var(--text-2)", lineHeight: 1.6, margin: 0 }}>
          No tienes permiso para acceder a Configuración.
        </p>
      </div>
    </div>
  );
}

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      style={{
        width: 42,
        height: 22,
        borderRadius: 999,
        border: "none",
        cursor: "pointer",
        position: "relative",
        background: checked ? RED : "var(--border)",
        transition: "background 0.2s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: checked ? 23 : 3,
          width: 16,
          height: 16,
          borderRadius: "50%",
          background: "#fff",
          transition: "left 0.2s",
        }}
      />
    </button>
  );
}

function inputStyle(hasError = false): React.CSSProperties {
  return {
    width: "100%",
    padding: "8px 12px",
    borderRadius: 8,
    border: hasError ? "1px solid var(--red)" : "1px solid var(--border)",
    background: "var(--bg-input)",
    color: "var(--text-1)",
    fontSize: 13,
    boxSizing: "border-box",
    outline: "none",
  };
}

function Modal({ children, width = 440, onClose }: { children: ReactNode; width?: number; onClose: () => void }) {
  return createPortal(
    <div
      style={{ position: "fixed", inset: 0, background: "radial-gradient(circle at center, rgba(211,47,47,0.12), transparent 70%), rgba(0,0,0,0.55)", backdropFilter: "blur(24px)", WebkitBackdropFilter: "blur(24px)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: "var(--z-modal)", padding: 16, overflowY: "auto" }}
      onClick={onClose}
    >
      <div
        className="animate-morph-enter"
        style={{ background: "var(--bg-card)", borderRadius: 16, padding: 24, width, maxWidth: `min(calc(100vw - 2rem), ${width}px)`, maxHeight: "90vh", overflowY: "auto", margin: "auto", boxShadow: "var(--elevation-brand-3)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <div>
      <label style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>
        {label} {required && <span style={{ color: RED }}>*</span>}
      </label>
      {children}
    </div>
  );
}



function CatalogoModal({
  title,
  fields,
  initial,
  onSave,
  onClose,
}: {
  title: string;
  fields: { name: string; label: string; type: string; required?: boolean }[];
  initial: Record<string, string>;
  onSave: (data: Record<string, string>) => void;
  onClose: () => void;
}) {
  const [valores, setValores] = useState<Record<string, string>>(initial);
  const [intentado, setIntentado] = useState(false);

  const guardar = () => {
    const faltante = fields.find((f) => f.required && !(valores[f.name] ?? "").trim());
    if (faltante) {
      setIntentado(true);
      document.getElementById(`catalogo-modal-${faltante.name}`)?.focus();
      return;
    }
    onSave(valores);
  };

  return (
    <Modal width={420} onClose={onClose}>
      <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>{title}</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {fields.map((f) => {
          const invalido = intentado && !!f.required && !(valores[f.name] ?? "").trim();
          return (
            <Field key={f.name} label={f.label} required={f.required}>
              <input
                id={`catalogo-modal-${f.name}`}
                type={f.type}
                value={valores[f.name] ?? ""}
                onChange={(e) => setValores((p) => ({ ...p, [f.name]: e.target.value }))}
                aria-invalid={invalido || undefined}
                style={inputStyle(invalido)}
              />
            </Field>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={onClose}>Cancelar</Button>
            <Button variant="brand" onClick={guardar}>Guardar</Button>
      </div>
    </Modal>
  );
}

export function SeguridadPage({ userRole }: { userRole: UserRole }) {
  const [activeTab, setActiveTab] = useState<Tab>("estacion");

  const { toast, confirm } = useAlert();
  const { puedeVer } = usePermisos();

  // ── Tab 1: Parámetros de la estación ─────────────────────────────────────────
  const [parametros, setParametros] = useState<ParametroSistema[]>([]);
  const [loadingParametros, setLoadingParametros] = useState(true);
  const [modalParametro, setModalParametro] = useState(false);
  const [nuevaClave, setNuevaClave] = useState("");
  const [nuevoValor, setNuevoValor] = useState("");
  const [firmasError, setFirmasError] = useState<Record<string, boolean>>({});
  const [anioFirmas, setAnioFirmas] = useState(String(new Date().getFullYear()));
  const [firmasAnioError, setFirmasAnioError] = useState(false);
  const [parametrosError, setParametrosError] = useState(false);
  const [nuevoParametroError, setNuevoParametroError] = useState(false);

  // ── Tab 2: Catálogos ─────────────────────────────────────────────────────────
  const [catalogoTipo, setCatalogoTipo] = useState<CatalogoVista>("rangos");
  const [catalogoItems, setCatalogoItems] = useState<CatalogoItem[]>([]);
  const [loadingCatalogos, setLoadingCatalogos] = useState(true);
  const [modalCatalogo, setModalCatalogo] = useState(false);
  const [editandoItem, setEditandoItem] = useState<CatalogoItem | null>(null);
  const [catNombre, setCatNombre] = useState("");
  const [catDescripcion, setCatDescripcion] = useState("");
  const [catNombreError, setCatNombreError] = useState(false);
  const [modalEliminar, setModalEliminar] = useState<CatalogoItem | null>(null);
  const [fusionItem, setFusionItem] = useState<CatalogoItem | null>(null);
  const [fusionDestinoId, setFusionDestinoId] = useState("");
  const [fusionando, setFusionando] = useState(false);

  const [modalHospital, setModalHospital] = useState(false);
  const [hospitalInicial, setHospitalInicial] = useState<Record<string, string>>({});
  const [editandoHospitalId, setEditandoHospitalId] = useState<number | null>(null);

  const [insumos, setInsumos] = useState<InsumoCatalogo[]>([]);
  const [loadingInsumos, setLoadingInsumos] = useState(false);
  const [modalInsumo, setModalInsumo] = useState(false);
  const [editandoInsumo, setEditandoInsumo] = useState<InsumoCatalogo | null>(null);
  const [insumoNombre, setInsumoNombre] = useState("");
  const [insumoCantidad, setInsumoCantidad] = useState("");
  const [insumoNombreError, setInsumoNombreError] = useState(false);
  const [modalEliminarInsumo, setModalEliminarInsumo] = useState<InsumoCatalogo | null>(null);

  // ── Tab 3: Usuarios y roles ──────────────────────────────────────────────────
  const [usuarios, setUsuarios] = useState<UsuarioConfig[]>([]);
  const [roles, setRoles] = useState<RolItem[]>([]);
  const [loadingUsuarios, setLoadingUsuarios] = useState(true);
  const [mostrarUsuariosInactivos, setMostrarUsuariosInactivos] = useState(false);

  const [modalUsername, setModalUsername] = useState<UsuarioConfig | null>(null);
  const [nuevoUsername, setNuevoUsername] = useState("");
  const [modalPassword, setModalPassword] = useState<UsuarioConfig | null>(null);
  const [nuevaPassword, setNuevaPassword] = useState("");

  // ── Tab 4: Matriz de permisos (siempre por usuario) ──────────────────────────
  const [selectedUsuarioId, setSelectedUsuarioId] = useState<string | null>(null);
  const [permisosAgrupados, setPermisosAgrupados] = useState<ModuloConPermisos[]>([]);
  const [modulosExpandidos, setModulosExpandidos] = useState<number[]>([]);
  const [loadingPermisos, setLoadingPermisos] = useState(false);

  // ── Tab 5: Auditoría ──────────────────────────────────────────────────────────
  const [auditoria, setAuditoria] = useState<AuditoriaAccion[]>([]);
  const [auditoriaLoading, setAuditoriaLoading] = useState(false);
  const [audUsuarioId, setAudUsuarioId] = useState("");
  const [audModulo, setAudModulo] = useState("");
  const [audAccion, setAudAccion] = useState("");
  const [audDesde, setAudDesde] = useState("");
  const [audHasta, setAudHasta] = useState("");
  const [auditoriaDetalle, setAuditoriaDetalle] = useState<AuditoriaAccion | null>(null);

  // ── Carga de datos ───────────────────────────────────────────────────────────
  const cargarParametros = useCallback(async () => {
    try {
      setLoadingParametros(true);
      const data = await getParametros();
      setParametros(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error loading parametros:", error);
    } finally {
      setLoadingParametros(false);
    }
  }, []);

  const cargarUsuariosYRoles = useCallback(async () => {
    try {
      setLoadingUsuarios(true);
      const [usuariosData, rolesData] = await Promise.all([getUsuarios(), getRoles()]);
      setUsuarios(Array.isArray(usuariosData) ? usuariosData : []);
      setRoles(Array.isArray(rolesData) ? rolesData : []);
    } catch (error) {
      console.error("Error loading usuarios/roles:", error);
    } finally {
      setLoadingUsuarios(false);
    }
  }, []);

  const cargarCatalogo = useCallback(async (tipo: CatalogoTipo) => {
    try {
      setLoadingCatalogos(true);
      const data = await getCatalogo(tipo);
      setCatalogoItems(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error loading catalogo:", error);
      // Conservar los datos previos ante fallos de red.
    } finally {
      setLoadingCatalogos(false);
    }
  }, []);

  const cargarInsumos = useCallback(async () => {
    try {
      setLoadingInsumos(true);
      const data = await getInsumos();
      setInsumos(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error loading insumos:", error);
    } finally {
      setLoadingInsumos(false);
    }
  }, []);

  const cargarPermisos = useCallback(async () => {
    try {
      setLoadingPermisos(true);

      if (!selectedUsuarioId) {
        setPermisosAgrupados([]);
        return;
      }

      const data: PermisoGranular[] = await listarPermisosPorUsuario(selectedUsuarioId);

      const agrupados = Object.values(
        data.reduce(
          (acc, p) => {
            const actual = acc[p.moduloId] ?? {
              moduloId: p.moduloId,
              moduloCodigo: p.moduloCodigo,
              moduloNombre: p.moduloNombre,
              permisos: [] as PermisoGranular[],
            };
            actual.permisos.push(p);
            acc[p.moduloId] = actual;
            return acc;
          },
          {} as Record<number, ModuloConPermisos>
        )
      );

      setPermisosAgrupados(agrupados);
    } catch (error) {
      console.error("Error loading permisos:", error);
      setPermisosAgrupados([]);
    } finally {
      setLoadingPermisos(false);
    }
  }, [selectedUsuarioId]);

  useEffect(() => {
    cargarParametros();
    cargarUsuariosYRoles();
  }, [cargarParametros, cargarUsuariosYRoles]);

  useEffect(() => {
    if (catalogoTipo === "insumos") {
      void cargarInsumos();
    } else {
      cargarCatalogo(catalogoTipo);
    }
  }, [catalogoTipo, cargarCatalogo, cargarInsumos]);

  useEffect(() => {
    if (usuarios.length > 0 && !selectedUsuarioId) {
      setSelectedUsuarioId(usuarios[0].usuarioId);
    }
  }, [usuarios, selectedUsuarioId]);

  useEffect(() => {
    void cargarPermisos();
  }, [cargarPermisos]);

  useEffect(() => {
    if (activeTab === "usuarios") {
      cargarUsuariosYRoles();
    }
  }, [activeTab, cargarUsuariosYRoles]);

  useEffect(() => {
    const handler = () => cargarUsuariosYRoles();
    window.addEventListener("usuarios-actualizados", handler);
    return () => window.removeEventListener("usuarios-actualizados", handler);
  }, [cargarUsuariosYRoles]);

  const cargarAuditoria = useCallback(async () => {
    setAuditoriaLoading(true);
    try {
      const res = await getAuditoria({
        usuarioId: audUsuarioId || undefined,
        modulo: audModulo || undefined,
        accion: audAccion || undefined,
        desde: audDesde || undefined,
        hasta: audHasta || undefined,
        tamanio: 100,
      });
      setAuditoria(res.items ?? []);
    } catch (error) {
      console.error("Error cargando auditoría:", error);
      setAuditoria([]);
    } finally {
      setAuditoriaLoading(false);
    }
  }, [audUsuarioId, audModulo, audAccion, audDesde, audHasta]);

  useEffect(() => {
    if (activeTab === "auditoria") {
      void cargarAuditoria();
    }
  }, [activeTab, cargarAuditoria]);

  useDataChanged("seguridad", () => {
    cargarParametros();
    cargarUsuariosYRoles();
    if (catalogoTipo === "insumos") void cargarInsumos();
    else cargarCatalogo(catalogoTipo);
  });

  if (!puedeVer("seguridad")) return <AccessDenied />;

  // ── Handlers: Parámetros ─────────────────────────────────────────────────────
  const getValor = (clave: string) => parametros.find((p) => p.clave === clave)?.valor ?? "";

  const setValor = (clave: string, valor: string) => {
    setParametros((prev) => {
      const exists = prev.some((p) => p.clave === clave);
      if (exists) return prev.map((p) => (p.clave === clave ? { ...p, valor } : p));
      return [...prev, { clave, valor }];
    });
  };

  const anioFirmaActivo = resolverAnioFirmas(anioFirmas);

  const parametrosExtra = parametros.filter(
    (p) => !PARAMETROS_PREDEFINIDOS.some((pre) => pre.clave === p.clave) && !esClaveFirmaOficial(p.clave)
  );

  const handleGuardarParametros = async () => {
    const faltante = PARAMETROS_PREDEFINIDOS.some((p) => p.required && !getValor(p.clave).trim());
    if (faltante) {
      setParametrosError(true);
      toast.warning("Campos incompletos: Por favor complete los datos obligatorios (*) antes de continuar.");
      focusFirstInvalidFieldSoon();
      return;
    }
    setParametrosError(false);
    try {
      await guardarParametros(parametros);
      toast.success("Los cambios se han guardado correctamente.");
      emitDataChanged("seguridad", "dashboard");
      await cargarParametros();
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al guardar los parámetros."));
    }
  };

  const handleGuardarFirmas = async () => {
    const anioValido = /^\d{4}$/.test(anioFirmas.trim())
      && Number(anioFirmas) >= 2000
      && Number(anioFirmas) <= 2100;
    if (!anioValido) {
      setFirmasAnioError(true);
      toast.warning("Indique un año válido para las firmas (2000–2100).");
      return;
    }
    setFirmasAnioError(false);
    const limpios = parametros.map((p) => ({ ...p, valor: (p.valor ?? "").trim() }));
    const faltantes: Record<string, boolean> = {};
    FIRMAS_OFICIALES.forEach((f) => {
      const valor = limpios.find((p) => p.clave === f.clave)?.valor ?? "";
      if (!valor) faltantes[f.clave] = true;
    });
    if (Object.keys(faltantes).length > 0) {
      setFirmasError(faltantes);
      toast.warning("Campos incompletos: Por favor complete los datos obligatorios (*) antes de continuar.");
      window.setTimeout(() => focusFirstInvalidField(), 50);
      return;
    }
    setFirmasError({});
    setParametros(limpios);
    try {
      await guardarParametros(limpios);
      toast.success("Las firmas se han guardado correctamente.");
      emitDataChanged("seguridad", "dashboard");
      await cargarParametros();
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al guardar las firmas."));
    }
  };

  const handleAgregarParametro = () => {
    if (!nuevaClave.trim() || !nuevoValor.trim()) {
      setNuevoParametroError(true);
      toast.warning("Campos incompletos: Por favor complete los datos obligatorios (*) antes de continuar.");
      focusFirstInvalidFieldSoon();
      return;
    }
    setNuevoParametroError(false);
    const clave = nuevaClave.trim().toUpperCase().replace(/\s+/g, "_");
    setParametros((prev) => {
      const exists = prev.some((p) => p.clave === clave);
      if (exists) return prev.map((p) => (p.clave === clave ? { ...p, valor: nuevoValor.trim() } : p));
      return [...prev, { clave, valor: nuevoValor.trim(), descripcion: "" }];
    });
    setNuevaClave("");
    setNuevoValor("");
    setModalParametro(false);
  };

  // ── Handlers: Catálogos ──────────────────────────────────────────────────────
  const abrirCrearCatalogo = () => {
    if (catalogoTipo === "insumos") return;
    if (catalogoTipo === "hospitales") {
      setEditandoHospitalId(null);
      setHospitalInicial({ nombre: "", direccion: "", telefono: "" });
      setModalHospital(true);
      return;
    }
    setEditandoItem(null);
    setCatNombre("");
    setCatDescripcion("");
    setCatNombreError(false);
    setModalCatalogo(true);
  };

  const abrirEditarCatalogo = (item: CatalogoItem) => {
    if (catalogoTipo === "insumos") return;
    if (catalogoTipo === "hospitales") {
      setEditandoHospitalId(item.id);
      setHospitalInicial({ nombre: item.nombre, direccion: "", telefono: "" });
      setModalHospital(true);
      return;
    }
    setEditandoItem(item);
    setCatNombre(item.nombre);
    setCatDescripcion(item.descripcion ?? "");
    setCatNombreError(false);
    setModalCatalogo(true);
  };

  const guardarCatalogo = async () => {
    if (catalogoTipo === "insumos") return;
    if (!catNombre.trim()) {
      setCatNombreError(true);
      toast.warning("Campos incompletos: Por favor complete los datos obligatorios (*) antes de continuar.");
      focusFirstInvalidFieldSoon();
      return;
    }
    try {
      if (editandoItem) {
        await actualizarCatalogo(catalogoTipo, editandoItem.id, catNombre.trim(), catDescripcion.trim() || undefined);
      } else {
        await crearCatalogo(catalogoTipo, catNombre.trim(), catDescripcion.trim() || undefined);
      }
      setModalCatalogo(false);
      toast.success("Los cambios se han guardado correctamente.");
      emitDataChanged("seguridad", "personal", "emergencias", "vehiculos", "inventario");
      await cargarCatalogo(catalogoTipo);
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al guardar el catálogo."));
    }
  };

  const guardarHospital = async (data: Record<string, string>) => {
    const nombre = (data.nombre ?? "").trim();
    if (!nombre) {
      toast.warning("Campos incompletos: Por favor complete los datos obligatorios (*) antes de continuar.");
      return;
    }
    try {
      const payload = {
        nombre,
        direccion: (data.direccion ?? "").trim() || undefined,
        telefono: (data.telefono ?? "").trim() || undefined,
      };
      if (editandoHospitalId) {
        await actualizarHospitalCompleto(editandoHospitalId, payload);
      } else {
        await crearHospitalCompleto(payload);
      }
      setModalHospital(false);
      toast.success("Los cambios se han guardado correctamente.");
      emitDataChanged("seguridad", "personal", "emergencias", "vehiculos", "inventario");
      if (catalogoTipo !== "insumos") await cargarCatalogo(catalogoTipo);
    } catch (error) {
      toast.error("Error al guardar el hospital.");
    }
  };

  const confirmarEliminarCatalogo = async () => {
    if (catalogoTipo === "insumos") return;
    if (!modalEliminar) return;
    try {
      await eliminarCatalogo(catalogoTipo, modalEliminar.id);
      setModalEliminar(null);
      toast.success("Los cambios se han guardado correctamente.");
      emitDataChanged("seguridad", "personal", "emergencias", "vehiculos", "inventario");
      await cargarCatalogo(catalogoTipo);
    } catch (error) {
      if (catalogoTipo === "gasolineras" && esRegistroVinculado(error)) {
        setFusionItem(modalEliminar);
        setFusionDestinoId("");
        setModalEliminar(null);
        return;
      }
      toast.error(getErrorMessage(error, "No se pudo eliminar el registro. Es posible que tenga registros asociados en otros módulos."));
    }
  };

  const confirmarFusionGasolinera = async () => {
    if (!fusionItem || !fusionDestinoId) return;
    setFusionando(true);
    try {
      const resultado = await fusionarGasolinera(fusionItem.id, Number(fusionDestinoId));
      toast.success(
        `${resultado.mensaje} ${resultado.cuponesReasignados} cupón(es) transferido(s) a "${resultado.destino}".`
      );
      setFusionItem(null);
      setFusionDestinoId("");
      emitDataChanged("seguridad", "vehiculos");
      if (catalogoTipo !== "insumos") await cargarCatalogo(catalogoTipo);
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo fusionar la gasolinera."));
    } finally {
      setFusionando(false);
    }
  };

  // ── Handlers: Insumos ────────────────────────────────────────────────────────
  const abrirCrearInsumo = () => {
    setEditandoInsumo(null);
    setInsumoNombre("");
    setInsumoCantidad("");
    setInsumoNombreError(false);
    setModalInsumo(true);
  };

  const abrirEditarInsumo = (ins: InsumoCatalogo) => {
    setEditandoInsumo(ins);
    setInsumoNombre(ins.nombre);
    setInsumoCantidad(String(ins.cantidadDisponible));
    setInsumoNombreError(false);
    setModalInsumo(true);
  };

  const guardarInsumo = async () => {
    if (!insumoNombre.trim()) {
      setInsumoNombreError(true);
      toast.warning("El nombre del insumo es obligatorio.");
      focusFirstInvalidFieldSoon();
      return;
    }
    try {
      const cantidad = Math.max(0, Number(insumoCantidad) || 0);
      if (editandoInsumo) {
        await actualizarInsumo(editandoInsumo.id, insumoNombre.trim(), cantidad);
      } else {
        await crearInsumo(insumoNombre.trim(), cantidad);
      }
      setModalInsumo(false);
      toast.success("Insumo guardado correctamente.");
      emitDataChanged("seguridad", "emergencias");
      await cargarInsumos();
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo guardar el insumo."));
    }
  };

  const confirmarEliminarInsumo = async () => {
    if (!modalEliminarInsumo) return;
    try {
      await eliminarInsumo(modalEliminarInsumo.id);
      setModalEliminarInsumo(null);
      toast.success("Insumo eliminado correctamente.");
      emitDataChanged("seguridad", "emergencias");
      await cargarInsumos();
    } catch (error) {
      toast.error(getErrorMessage(error, "No se pudo eliminar el insumo. Es posible que ya haya sido utilizado en emergencias."));
    }
  };

  // ── Handlers: Usuarios ───────────────────────────────────────────────────────
  const handleEstado = async (u: UsuarioConfig, estado: boolean) => {
    try {
      await cambiarEstadoUsuario(u.usuarioId, estado);
      setUsuarios((prev) => prev.map((x) => (x.usuarioId === u.usuarioId ? { ...x, estado } : x)));
      window.dispatchEvent(new CustomEvent("usuarios-actualizados"));
      emitDataChanged("seguridad", "personal", "dashboard");
      toast.success("Los cambios se han guardado correctamente.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al cambiar el estado del usuario."));
    }
  };

  const handleRol = async (u: UsuarioConfig, rolId: number) => {
    if (!rolId) return;
    try {
      await cambiarRolUsuario(u.usuarioId, rolId);
      const rol = roles.find((r) => r.id === rolId);
      setUsuarios((prev) =>
        prev.map((x) => (x.usuarioId === u.usuarioId ? { ...x, rolId, rolNombre: rol?.nombre ?? "" } : x))
      );
      window.dispatchEvent(new CustomEvent("usuarios-actualizados"));
      emitDataChanged("seguridad", "personal", "dashboard");
      toast.success("Los cambios se han guardado correctamente.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al cambiar el rol del usuario."));
    }
  };

  const handleDesbloquear = async (u: UsuarioConfig) => {
    try {
      await desbloquearUsuario(u.usuarioId);
      setUsuarios((prev) =>
        prev.map((x) => (x.usuarioId === u.usuarioId ? { ...x, bloqueada: false, intentosFallidos: 0 } : x))
      );
      toast.success("Usuario desbloqueado correctamente.");
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al desbloquear el usuario."));
    }
  };

  const handleCambiarUsername = async () => {
    if (!modalUsername) return;
    const username = nuevoUsername.trim();
    if (!username) {
      toast.warning("Ingrese el nuevo nombre de usuario.");
      document.getElementById("seg-username-input")?.focus();
      return;
    }
    if (!modalUsername.personalId) {
      toast.error("El usuario no está vinculado a un registro de personal.");
      return;
    }
    try {
      await actualizarAccesoSistema(modalUsername.personalId, { username, password: "", rolId: 0 });
      setUsuarios((prev) =>
        prev.map((x) => (x.usuarioId === modalUsername.usuarioId ? { ...x, username } : x))
      );
      window.dispatchEvent(new CustomEvent("usuarios-actualizados"));
      emitDataChanged("seguridad", "personal", "dashboard");
      toast.success("Nombre de usuario actualizado correctamente.");
      setModalUsername(null);
      setNuevoUsername("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al cambiar el usuario"));
    }
  };

  const handleCambiarPassword = async () => {
    if (!modalPassword) return;
    if (nuevaPassword.length < 8) {
      toast.warning("La contraseña debe tener al menos 8 caracteres.");
      document.getElementById("seg-password-input")?.focus();
      return;
    }
    if (!modalPassword.personalId) {
      toast.error("El usuario no está vinculado a un registro de personal.");
      return;
    }
    try {
      await actualizarAccesoSistema(modalPassword.personalId, { username: "", password: nuevaPassword, rolId: 0 });
      window.dispatchEvent(new CustomEvent("usuarios-actualizados"));
      emitDataChanged("seguridad", "personal", "dashboard");
      toast.success("Contraseña actualizada correctamente.");
      setModalPassword(null);
      setNuevaPassword("");
    } catch (error) {
      toast.error(getErrorMessage(error, "Error al cambiar la contraseña"));
    }
  };

  // ── Handlers: Permisos ───────────────────────────────────────────────────────
  const guardarPermisosActuales = async (permisoIds: number[]) => {
    try {
      if (!selectedUsuarioId) return;
      await asignarPermisosUsuario(selectedUsuarioId, permisoIds);
      toast.success("Permisos actualizados");
      emitDataChanged("seguridad");
    } catch (error) {
      console.error("Error guardando permisos:", error);
      toast.error("Error guardando permisos");
      await cargarPermisos();
    }
  };

  const handleTogglePermiso = async (permisoId: number, asignado: boolean) => {
    setPermisosAgrupados((prev) =>
      prev.map((m) => ({
        ...m,
        permisos: m.permisos.map((p) => (p.permisoId === permisoId ? { ...p, asignado } : p)),
      }))
    );

    const todos = permisosAgrupados.flatMap((m) => m.permisos);
    const ids = todos
      .filter((p) => (p.permisoId === permisoId ? asignado : p.asignado))
      .map((p) => p.permisoId);
    await guardarPermisosActuales(ids);
  };

  const handleModuloMasterToggle = async (moduloId: number, checked: boolean) => {
    const nuevos = permisosAgrupados.map((m) =>
      m.moduloId === moduloId ? { ...m, permisos: m.permisos.map((p) => ({ ...p, asignado: checked })) } : m
    );
    setPermisosAgrupados(nuevos);
    const permisoIds = nuevos.flatMap((m) => m.permisos).filter((p) => p.asignado).map((p) => p.permisoId);
    await guardarPermisosActuales(permisoIds);
  };

  const toggleModuloExpandido = (moduloId: number) => {
    setModulosExpandidos((prev) =>
      prev.includes(moduloId) ? prev.filter((id) => id !== moduloId) : [...prev, moduloId]
    );
  };

  const getModuloDescripcion = (moduloCodigo: string): string => {
    const descripciones: Record<string, string> = {
      analytics: "Panel de control y analíticas",
      emergencias: "Servicios de emergencia: registro y atención",
      inventario: "Insumos, equipos y movimientos",
      vehiculos: "Unidades, mantenimientos y cupones de combustible",
      donaciones: "Registro, libro mensual y seguimiento",
      finanzas: "Ingresos, gastos y resumen financiero",
      personal: "Miembros y accesos al sistema",
      reportes: "Reportes y estadísticas",
      seguridad: "Parámetros, catálogos, usuarios, roles y permisos",
      configuracion: "Parámetros, catálogos, usuarios, roles y permisos",
      catalogos: "Listas maestras y catálogos",
      roles: "Roles y permisos del sistema",
      usuarios: "Usuarios y accesos",
      parametros: "Parámetros de la estación",
    };
    return descripciones[moduloCodigo] || "Gestión del módulo";
  };

  const tabs: { key: Tab; label: string }[] = [
    { key: "estacion", label: "Datos de la Estación" },
    { key: "catalogos", label: "Catálogos de opciones" },
    { key: "usuarios", label: "Usuarios y Roles" },
    { key: "permisos", label: "Matriz de Permisos" },
    { key: "auditoria", label: "Auditoría" },
  ];

  const catalogoActual = CATALOGOS_OPCIONES.find((c) => c.key === catalogoTipo);

  return (
    <div style={{ background: "var(--bg-page)", minHeight: "100vh", fontFamily: "Inter, sans-serif" }}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 sm:gap-3.5 px-4 py-5 sm:px-7" style={{ background: "var(--bg-card)", borderBottom: "1px solid var(--border)" }}>
        <div style={{ width: 42, height: 42, borderRadius: 12, background: "var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <Shield size={22} color={RED} />
        </div>
        <div>
          <h1 style={{ fontFamily: "Manrope, sans-serif", fontWeight: 800, fontSize: 20, color: "var(--text-1)", margin: 0 }}>
            Configuración del Sistema
          </h1>
          <p style={{ fontFamily: "Inter, sans-serif", fontSize: 13, color: "var(--text-3)", margin: 0 }}>
            Estación, catálogos, usuarios, roles y permisos
          </p>
        </div>
      </div>

      <div className="px-4 pb-10 pt-4 sm:px-7 sm:pt-5">
        {/* Tabs */}
        <div style={{ display: "flex", gap: 8, marginBottom: 20, borderBottom: "1px solid var(--border)", flexWrap: "wrap" }}>
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setActiveTab(t.key)}
              style={{
                padding: "10px 16px",
                background: "transparent",
                border: "none",
                borderBottom: activeTab === t.key ? `2px solid ${RED}` : "2px solid transparent",
                color: activeTab === t.key ? RED : "var(--text-2)",
                fontWeight: activeTab === t.key ? 700 : 500,
                fontSize: 13,
                cursor: "pointer",
                fontFamily: "Inter, sans-serif",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Tab 1: Datos de la Estación ── */}
        {activeTab === "estacion" && (
          <div style={{ maxWidth: 640, background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border)", padding: 24 }}>
            {loadingParametros ? (
              <p style={{ color: "var(--text-3)", fontSize: 13 }}>Cargando...</p>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {PARAMETROS_PREDEFINIDOS.map((p) => (
                    <div key={p.clave}>
                      <Field label={p.label} required={p.required}>
                        <input
                          type="text"
                          value={getValor(p.clave)}
                          onChange={(e) => setValor(p.clave, e.target.value)}
                          aria-invalid={parametrosError && p.required && !getValor(p.clave).trim() ? true : undefined}
                          style={inputStyle(parametrosError && p.required && !getValor(p.clave).trim())}
                        />
                      </Field>
                    </div>
                  ))}
                </div>

                {parametrosExtra.length > 0 && (
                  <div style={{ marginTop: 20 }}>
                    <p style={{ fontSize: 12, fontWeight: 700, color: "var(--text-2)", margin: "0 0 10px" }}>Otros parámetros</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {parametrosExtra.map((p) => (
                        <div key={p.clave} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <span style={{ fontSize: 12, color: "var(--text-3)", minWidth: 120, fontFamily: "monospace" }}>{p.clave}</span>
                          <input
                            type="text"
                            value={p.valor}
                            onChange={(e) => setValor(p.clave, e.target.value)}
                            style={{ ...inputStyle(), flex: 1 }}
                          />
                          <button
                            onClick={() => setParametros((prev) => prev.filter((x) => x.clave !== p.clave))}
                            style={{ background: "transparent", border: "none", color: "var(--text-3)", cursor: "pointer" }}
                            title="Eliminar parámetro"
                          >
                            <X size={16} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 10, marginTop: 24 }}>
                  <button
                    onClick={() => setModalParametro(true)}
                    style={{ padding: "8px 16px", borderRadius: 8, border: `1px solid ${RED}`, background: "var(--bg-card)", color: RED, fontSize: 13, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
                  >
                    <Plus size={14} /> Agregar Parámetro
                  </button>
          <Button variant="brand" onClick={handleGuardarParametros}>
            <Save size={14} /> Guardar Cambios
          </Button>
                </div>
              </>
            )}
          </div>
        )}

        {/* ── Tab 2: Catálogos de opciones ── */}
        {activeTab === "catalogos" && (
          <div style={{ maxWidth: 720, background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border)", padding: 24 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 20 }}>
              <div style={{ flex: 1 }}>
                <Field label="Catálogo">
                  <select value={catalogoTipo} onChange={(e) => setCatalogoTipo(e.target.value as CatalogoVista)} style={inputStyle()}>
                    {CATALOGOS_OPCIONES.map((c) => (
                      <option key={c.key} value={c.key}>{c.label}</option>
                    ))}
                  </select>
                </Field>
              </div>
            <Button variant="brand" onClick={catalogoTipo === "insumos" ? abrirCrearInsumo : abrirCrearCatalogo}>
              <Plus size={14} /> Nuevo
            </Button>
            </div>

            {catalogoTipo === "insumos" ? (
              <>
                <p style={{ fontSize: 12, color: "var(--text-3)", margin: "0 0 16px" }}>
                  Catálogo de insumos médicos con cantidad disponible (editable para reabastecer) y total utilizado en servicios.
                </p>
                {loadingInsumos ? (
                  <p style={{ color: "var(--text-3)", fontSize: 13 }}>Cargando...</p>
                ) : insumos.length === 0 ? (
                  <p style={{ color: "var(--text-3)", fontSize: 13 }}>No hay insumos registrados.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {insumos.map((ins) => (
                      <div
                        key={ins.id}
                        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-input)" }}
                      >
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{ins.nombre}</p>
                          <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--text-3)" }}>
                            Disponible: <strong style={{ color: "var(--text-2)" }}>{ins.cantidadDisponible}</strong>
                            {" · "}Utilizado: <strong style={{ color: "var(--text-2)" }}>{ins.totalUtilizado}</strong>
                          </p>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => abrirEditarInsumo(ins)}
                            style={{ background: "transparent", border: "none", color: "var(--text-2)", cursor: "pointer", padding: 6 }}
                            title="Editar / reabastecer"
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            onClick={() => setModalEliminarInsumo(ins)}
                            style={{ background: "transparent", border: "none", color: RED, cursor: "pointer", padding: 6 }}
                            title="Eliminar"
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : loadingCatalogos ? (
              <p style={{ color: "var(--text-3)", fontSize: 13 }}>Cargando...</p>
            ) : catalogoItems.length === 0 ? (
              <p style={{ color: "var(--text-3)", fontSize: 13 }}>No hay registros en {catalogoActual?.label ?? "este catálogo"}.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {catalogoItems.map((item) => (
                  <div
                    key={item.id}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-input)" }}
                  >
                    <div>
                      <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: "var(--text-1)" }}>{item.nombre}</p>
                      {item.descripcion && <p style={{ margin: 0, fontSize: 11, color: "var(--text-3)" }}>{item.descripcion}</p>}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        onClick={() => abrirEditarCatalogo(item)}
                        style={{ background: "transparent", border: "none", color: "var(--text-2)", cursor: "pointer", padding: 6 }}
                        title="Editar"
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        onClick={() => setModalEliminar(item)}
                        style={{ background: "transparent", border: "none", color: RED, cursor: "pointer", padding: 6 }}
                        title="Eliminar"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div style={{ marginTop: 28, borderTop: "1px solid var(--border)", paddingTop: 20 }}>
              <p style={{ fontSize: 15, fontWeight: 800, color: "var(--text-1)", margin: "0 0 4px" }}>Directiva / Firmas Oficiales</p>
              <p style={{ fontSize: 12, color: "var(--text-3)", margin: "0 0 16px" }}>
                Cargos y nombres de la directiva para las impresiones. Cada año puede tener sus propias firmas; si un campo anual queda vacío se usa el nombre configurado actualmente.
              </p>
              <div style={{ maxWidth: 180, marginBottom: 16 }}>
                <Field label="Año de firmas">
                  <input
                    type="number"
                    min={2000}
                    max={2100}
                    value={anioFirmas}
                    onChange={(e) => {
                      setAnioFirmas(e.target.value);
                      setFirmasAnioError(false);
                    }}
                    placeholder={String(new Date().getFullYear())}
                    style={inputStyle(firmasAnioError)}
                    className={firmasAnioError ? "field-error-shake" : undefined}
                    aria-invalid={firmasAnioError || undefined}
                  />
                </Field>
              </div>
              <p style={{ fontSize: 12, fontWeight: 700, color: "var(--text-2)", margin: "0 0 10px" }}>
                Firma del año {anioFirmaActivo}
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {FIRMAS_OFICIALES.map((f) => {
                  const claveCargo = claveFirmaAnual(f.clave, "CARGO", anioFirmaActivo);
                  const claveNombre = claveFirmaAnual(f.clave, "NOMBRE", anioFirmaActivo);
                  return (
                    <div key={f.clave} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Field label={`${f.cargo} · Cargo`}>
                        <input
                          type="text"
                          aria-label={`Cargo ${f.cargo} ${anioFirmaActivo}`}
                          value={getValor(claveCargo)}
                          onChange={(e) => setValor(claveCargo, e.target.value)}
                          placeholder={f.cargo}
                          style={inputStyle()}
                        />
                      </Field>
                      <Field label={`${f.cargo} · Nombre`}>
                        <input
                          type="text"
                          aria-label={`Nombre ${f.cargo} ${anioFirmaActivo}`}
                          value={getValor(claveNombre)}
                          onChange={(e) => setValor(claveNombre, e.target.value)}
                          placeholder={getValor(f.clave) || f.defaultNombre}
                          style={inputStyle()}
                        />
                      </Field>
                    </div>
                  );
                })}
              </div>

              <p style={{ fontSize: 12, fontWeight: 700, color: "var(--text-2)", margin: "22px 0 10px" }}>
                Nombres base (respaldo para años sin configuración)
              </p>
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {FIRMAS_OFICIALES.map((f) => (
                  <Field key={f.clave} label={f.cargo}>
                    <input
                      type="text"
                      value={getValor(f.clave)}
                      onChange={(e) => {
                        setValor(f.clave, e.target.value);
                        setFirmasError((prev) => {
                          if (!prev[f.clave]) return prev;
                          const next = { ...prev };
                          delete next[f.clave];
                          return next;
                        });
                      }}
                      placeholder={f.defaultNombre}
                      style={inputStyle()}
                      className={firmasError[f.clave] ? "field-error-shake" : undefined}
                      aria-invalid={firmasError[f.clave] || undefined}
                    />
                  </Field>
                ))}
              </div>
              <div style={{ marginTop: 20 }}>
                <Button variant="brand" onClick={handleGuardarFirmas}>
                  <Save size={14} /> Guardar Firmas
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* ── Tab 3: Usuarios y Roles ── */}
        {activeTab === "usuarios" && (
          <>
          <div className="mb-3 flex justify-end">
            <FiltroEliminados
              visible={userRole === "admin"}
              checked={mostrarUsuariosInactivos}
              onChange={setMostrarUsuariosInactivos}
              label="Papelera (usuarios inactivos)"
            />
          </div>
          <DataTable<UsuarioConfig>
            columns={[
              { key: "nombre", header: "Nombre Completo", cell: (u) => <span className="font-semibold" style={{ color: "var(--text-1)" }}>{u.nombreCompleto}</span> },
              { key: "usuario", header: "Usuario", cell: (u) => (
                <div className="flex items-center gap-2">
                  <span style={{ fontFamily: "monospace", color: "var(--text-2)" }}>@{u.username}</span>
                  <button
                    onClick={() => { setModalUsername(u); setNuevoUsername(u.username); }}
                    style={{ background: "transparent", border: "none", color: "var(--text-2)", cursor: "pointer", padding: 2, display: "flex", alignItems: "center" }}
                    title="Cambiar usuario"
                  >
                    <Pencil size={14} />
                  </button>
                </div>
              ) },
              { key: "rol", header: "Rol", cell: (u) => (
                <select
                  value={u.rolId}
                  onChange={(e) => handleRol(u, Number(e.target.value))}
                  style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid var(--border)", background: "var(--bg-input)", color: "var(--text-1)", fontSize: 12 }}
                >
                  <option value={0}>Sin rol</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>{r.nombre}</option>
                  ))}
                </select>
              ) },
              { key: "password", header: "Contraseña", cell: (u) => (
                <button
                  onClick={() => { setModalPassword(u); setNuevaPassword(""); }}
                  style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 10px", fontSize: 12, fontWeight: 600, color: "var(--text-2)", cursor: "pointer", display: "flex", alignItems: "center", gap: 6 }}
                >
                  <Lock size={13} /> Cambiar
                </button>
              ) },
              { key: "estado", header: "Estado", cell: (u) => <Toggle checked={u.estado} onChange={(v) => handleEstado(u, v)} /> },
              { key: "bloqueo", header: "Bloqueo", cell: (u) =>
                u.bloqueada ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ background: "#fee2e2", color: "#b91c1c", borderRadius: 999, padding: "2px 10px", fontSize: 12, fontWeight: 700 }}>Bloqueado</span>
                    <button
                      onClick={() => handleDesbloquear(u)}
                      style={{ background: "transparent", border: "1px solid var(--border)", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 600, color: "var(--text-2)", cursor: "pointer" }}
                    >
                      Desbloquear
                    </button>
                  </div>
                ) : (
                  <span style={{ color: "var(--text-3)" }}>—</span>
                )
              },
            ]}
            data={mostrarUsuariosInactivos ? usuarios.filter((u) => !u.estado) : usuarios}
            getRowKey={(u) => u.usuarioId}
            loading={loadingUsuarios}
            emptyIcon={Shield}
            emptyTitle="No hay usuarios registrados"
            emptyDescription="Los usuarios del sistema aparecerán aquí."
          />
          </>
        )}

        {/* ── Tab 4: Matriz de Permisos ── */}
        {activeTab === "permisos" && (
          <div style={{ maxWidth: 900, background: "var(--bg-card)", borderRadius: 16, border: "1px solid var(--border)", padding: 24 }}>
            <p style={{ margin: "0 0 16px", fontSize: 12, color: "var(--text-3)", lineHeight: 1.5 }}>
              Acciones exclusivas del <strong style={{ color: "var(--text-1)" }}>Administrador</strong>: Papelera / Reactivación, Aprobación de edición y Asignación de mantenimiento.
            </p>
            {/* Selector de Usuario (arquitectura 100% por usuario) */}
            <div style={{ display: "flex", gap: 16, marginBottom: 20, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ flex: 1, minWidth: 200 }}>
                <Field label="Usuario">
                  <select value={selectedUsuarioId ?? ""} onChange={(e) => setSelectedUsuarioId(e.target.value || null)} style={inputStyle()}>
                    <option value="">Seleccionar usuario</option>
                    {usuarios.map((u) => (
                      <option key={u.usuarioId} value={u.usuarioId}>
                        {u.nombreCompleto} (@{u.username})
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </div>

            {loadingPermisos ? (
              <p style={{ color: "var(--text-3)", fontSize: 13, textAlign: "center", padding: 40 }}>Cargando permisos...</p>
            ) : !selectedUsuarioId ? (
              <p style={{ color: "var(--text-3)", fontSize: 13, textAlign: "center", padding: 40 }}>
                Seleccione un usuario para gestionar sus permisos
              </p>
            ) : permisosAgrupados.length === 0 ? (
              <p style={{ color: "var(--text-3)", fontSize: 13, textAlign: "center", padding: 40 }}>
                No hay permisos definidos en el sistema
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {permisosAgrupados.map((modulo) => {
                  const todosAsignados = modulo.permisos.length > 0 && modulo.permisos.every((p) => p.asignado);
                  const algunoAsignado = modulo.permisos.some((p) => p.asignado);
                  const expandido = modulosExpandidos.includes(modulo.moduloId);
                  const asignadosCount = modulo.permisos.filter((p) => p.asignado).length;

                  return (
                    <div
                      key={modulo.moduloId}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 12,
                        overflow: "hidden",
                        background: "var(--bg-input)",
                      }}
                    >
                      {/* Header Módulo con Master Toggle */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 12,
                          padding: "14px 16px",
                          background: todosAsignados ? "var(--brand-50)" : "transparent",
                        }}
                      >
                        <CheckboxIndeterminado
                          checked={todosAsignados}
                          indeterminate={algunoAsignado && !todosAsignados}
                          onChange={(v) => void handleModuloMasterToggle(modulo.moduloId, v)}
                          className="w-5 h-5"
                        />
                        <span title="Acceso completo al módulo" style={{ fontSize: 11, color: "var(--text-3)", whiteSpace: "nowrap" }}>Acceso completo</span>
                        <button
                          type="button"
                          onClick={() => toggleModuloExpandido(modulo.moduloId)}
                          style={{
                            flex: 1,
                            display: "flex",
                            alignItems: "center",
                            gap: 12,
                            background: "transparent",
                            border: "none",
                            cursor: "pointer",
                            textAlign: "left",
                            padding: 0,
                          }}
                        >
                          <div style={{ flex: 1 }}>
                            <p style={{ margin: 0, fontSize: 13, fontWeight: 700, color: "var(--text-1)" }}>{modulo.moduloNombre}</p>
                            <p style={{ margin: "2px 0 0", fontSize: 11, color: "var(--text-3)" }}>
                              {getModuloDescripcion(modulo.moduloCodigo)}
                            </p>
                          </div>
                          <ChevronDown
                            size={16}
                            style={{
                              color: "var(--text-3)",
                              transform: expandido ? "rotate(180deg)" : "none",
                              transition: "transform 0.15s ease",
                            }}
                          />
                        </button>
                      </div>

                      {/* Permisos del Módulo (colapsable) */}
                      {expandido && (
                        <div style={{ borderTop: "1px solid var(--border)", background: "var(--bg-card)" }}>
                          {modulo.permisos.map((permiso) => (
                            <label
                              key={permiso.permisoId}
                              className="flex items-center gap-3 p-3 cursor-pointer hover:bg-[var(--bg-hover)] border-b last:border-b-0"
                              style={{ borderColor: "var(--border)" }}
                            >
                              <input
                                type="checkbox"
                                checked={permiso.asignado}
                                onChange={(e) => void handleTogglePermiso(permiso.permisoId, e.target.checked)}
                                className="w-4 h-4 flex-shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                <p style={{ margin: 0, fontSize: 12, fontWeight: 500, color: "var(--text-1)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  {permiso.nombre}
                                </p>
                                {permiso.descripcion && (
                                  <p style={{ margin: "2px 0 0", fontSize: 10, color: "var(--text-3)" }}>{permiso.descripcion}</p>
                                )}
                              </div>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ── Tab 5: Auditoría ── */}
        {activeTab === "auditoria" && (
          <DataTable<AuditoriaAccion>
            columns={[
              { key: "fecha", header: "Fecha / Hora", cell: (a) => <span style={{ color: "var(--text-2)", fontSize: 12, whiteSpace: "nowrap" }}>{new Date(a.fechaHora).toLocaleString("es-GT")}</span> },
              { key: "usuario", header: "Usuario / Rol", cell: (a) => (
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
                    <span className="font-semibold" style={{ color: "var(--text-1)" }}>{a.nombreCompleto || a.usuarioNombre || "—"}</span>
                    {a.usuarioUsername && <span style={{ color: "var(--text-3)", fontSize: 11 }}>@{a.usuarioUsername}</span>}
                    {(() => { const b = rolBadge(a.usuarioRol); return <span style={{ background: b.bg, color: b.fg, borderRadius: 999, padding: "1px 8px", fontSize: 11, fontWeight: 700 }}>{b.label}</span>; })()}
                  </div>
                ) },
              { key: "modulo", header: "Módulo", cell: (a) => <span style={{ color: "var(--text-2)" }}>{MODULOS_AUDITORIA.find((m) => m.value === a.modulo)?.label ?? a.modulo}</span> },
              { key: "resumen", header: "Resumen", cell: (a) => <span style={{ color: "var(--text-2)", fontSize: 12 }}>{a.descripcionLegible || a.accion}</span> },
              { key: "detalle", header: "", cell: (a) => <Button variant="brand-outline" size="sm" onClick={() => setAuditoriaDetalle(a)}>Ver detalle</Button> },
            ]}
            data={auditoria}
            getRowKey={(a) => a.accionId}
            loading={auditoriaLoading}
            emptyIcon={Shield}
            emptyTitle="Sin acciones registradas"
            emptyDescription="Las acciones de los usuarios del sistema aparecerán aquí."
            toolbar={
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <select value={audUsuarioId} onChange={(e) => setAudUsuarioId(e.target.value)} style={{ ...inputStyle(), width: 220, maxWidth: "100%" }}>
                  <option value="">Todos los usuarios</option>
                  {usuarios.map((u) => (
                    <option key={u.usuarioId} value={u.usuarioId}>{u.nombreCompleto} (@{u.username})</option>
                  ))}
                </select>
                <select value={audModulo} onChange={(e) => setAudModulo(e.target.value)} style={{ ...inputStyle(), width: 170, maxWidth: "100%" }}>
                  <option value="">Todos los módulos</option>
                  {MODULOS_AUDITORIA.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                <select value={audAccion} onChange={(e) => setAudAccion(e.target.value)} style={{ ...inputStyle(), width: 170, maxWidth: "100%" }}>
                  <option value="">Todas las acciones</option>
                  {ACCIONES_AUDITORIA.map((m) => (
                    <option key={m.value} value={m.value}>{m.label}</option>
                  ))}
                </select>
                <DateFilterInput value={audDesde} onChange={setAudDesde} title="Desde" style={{ ...inputStyle(), width: 150, maxWidth: "100%" }} />
                <DateFilterInput value={audHasta} onChange={setAudHasta} title="Hasta" style={{ ...inputStyle(), width: 150, maxWidth: "100%" }} />
              </div>
            }
          />
        )}
      </div>

      {/* ── Modal: Agregar Parámetro ── */}
      {modalParametro && (
        <Modal width={380} onClose={() => setModalParametro(false)}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Agregar Parámetro</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field label="Clave" required>
              <input
                id="nuevo-param-clave"
                type="text"
                value={nuevaClave}
                onChange={(e) => { setNuevaClave(e.target.value); setNuevoParametroError(false); }}
                aria-invalid={nuevoParametroError && !nuevaClave.trim() ? true : undefined}
                style={inputStyle(nuevoParametroError && !nuevaClave.trim())}
              />
            </Field>
            <Field label="Valor" required>
              <input
                id="nuevo-param-valor"
                type="text"
                value={nuevoValor}
                onChange={(e) => { setNuevoValor(e.target.value); setNuevoParametroError(false); }}
                aria-invalid={nuevoParametroError && !nuevoValor.trim() ? true : undefined}
                style={inputStyle(nuevoParametroError && !nuevoValor.trim())}
              />
            </Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalParametro(false)}>Cancelar</Button>
            <Button variant="brand" onClick={handleAgregarParametro}>Agregar</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Crear/Editar Catálogo ── */}
      {modalCatalogo && (
        <Modal width={420} onClose={() => setModalCatalogo(false)}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>
            {editandoItem ? "Editar registro" : `Nuevo registro — ${catalogoActual?.label ?? ""}`}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field label="Nombre" required>
              <input
                type="text"
                value={catNombre}
                onChange={(e) => { setCatNombre(e.target.value); setCatNombreError(false); }}
                aria-invalid={catNombreError || undefined}
                style={inputStyle(catNombreError)}
              />
            </Field>
            <Field label="Descripción">
              <input type="text" value={catDescripcion} onChange={(e) => setCatDescripcion(e.target.value)} style={inputStyle()} />
            </Field>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalCatalogo(false)}>Cancelar</Button>
            <Button variant="brand" onClick={guardarCatalogo}>{editandoItem ? "Guardar" : "Agregar"}</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Catálogo complejo (Hospitales) ── */}
      {modalHospital && (
        <CatalogoModal
          title={editandoHospitalId ? "Editar Hospital" : "Nuevo Hospital"}
          fields={CATALOGOS_COMPLEJOS.hospitales.fields}
          initial={hospitalInicial}
          onSave={guardarHospital}
          onClose={() => setModalHospital(false)}
        />
      )}

      {/* ── Modal: Confirmar eliminación de catálogo ── */}
      {modalEliminar && (
        <Modal width={400} onClose={() => setModalEliminar(null)}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Eliminar registro</h3>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>
            ¿Está seguro de que desea eliminar <strong style={{ color: "var(--text-1)" }}>{modalEliminar.nombre}</strong>?
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalEliminar(null)}>Cancelar</Button>
            <Button variant="brand" onClick={confirmarEliminarCatalogo}>Eliminar</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Fusionar gasolinera con cupones vinculados ── */}
      {fusionItem && (
        <Modal width={460} onClose={() => { if (!fusionando) setFusionItem(null); }}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>
            Fusionar gasolinera duplicada
          </h3>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>
            La gasolinera <strong style={{ color: "var(--text-1)" }}>{fusionItem.nombre}</strong> tiene cupones
            vinculados y no se puede eliminar directamente. Selecciona la gasolinera correcta para transferir
            todos sus cupones antes de eliminarla.
          </p>
          <label style={{ display: "block", marginBottom: 6, fontSize: 12, fontWeight: 600, color: "var(--text-2)" }}>
            Transferir cupones vinculados a...
          </label>
          <select
            value={fusionDestinoId}
            onChange={(e) => setFusionDestinoId(e.target.value)}
            style={inputStyle()}
            disabled={fusionando}
          >
            <option value="">Selecciona una gasolinera</option>
            {catalogoItems
              .filter((item) => item.id !== fusionItem.id)
              .map((item) => (
                <option key={item.id} value={item.id}>{item.nombre}</option>
              ))}
          </select>
          {catalogoItems.filter((item) => item.id !== fusionItem.id).length === 0 && (
            <p style={{ margin: "8px 0 0", fontSize: 11, color: "var(--red)" }}>
              No hay otra gasolinera disponible para recibir los cupones.
            </p>
          )}
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setFusionItem(null)} disabled={fusionando}>
              Cancelar
            </Button>
            <Button
              variant="brand"
              onClick={confirmarFusionGasolinera}
              loading={fusionando}
              disabled={!fusionDestinoId}
            >
              Transferir y eliminar
            </Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Crear / Editar insumo ── */}
      {modalInsumo && (
        <Modal width={420} onClose={() => setModalInsumo(false)}>
          <h3 style={{ margin: "0 0 16px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>
            {editandoInsumo ? "Editar insumo" : "Nuevo insumo"}
          </h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Field label="Nombre" required>
              <input
                type="text"
                value={insumoNombre}
                onChange={(e) => { setInsumoNombre(e.target.value); setInsumoNombreError(false); }}
                aria-invalid={insumoNombreError || undefined}
                style={inputStyle(insumoNombreError)}
                className={insumoNombreError ? "field-error-shake" : undefined}
              />
            </Field>
            <Field label={editandoInsumo ? "Cantidad disponible (editable para reabastecer)" : "Cantidad disponible inicial"}>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                value={insumoCantidad}
                onChange={(e) => setInsumoCantidad(e.target.value)}
                onWheel={(e) => e.currentTarget.blur()}
                style={inputStyle()}
                placeholder="0"
              />
            </Field>
            {editandoInsumo && (
              <p style={{ margin: 0, fontSize: 11, color: "var(--text-3)" }}>
                Total utilizado en servicios: <strong style={{ color: "var(--text-2)" }}>{editandoInsumo.totalUtilizado}</strong>
              </p>
            )}
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalInsumo(false)}>Cancelar</Button>
            <Button variant="brand" onClick={guardarInsumo}>{editandoInsumo ? "Guardar" : "Agregar"}</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Confirmar eliminación de insumo ── */}
      {modalEliminarInsumo && (
        <Modal width={400} onClose={() => setModalEliminarInsumo(null)}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Eliminar insumo</h3>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-2)", lineHeight: 1.5 }}>
            ¿Está seguro de que desea eliminar <strong style={{ color: "var(--text-1)" }}>{modalEliminarInsumo.nombre}</strong>?
          </p>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalEliminarInsumo(null)}>Cancelar</Button>
            <Button variant="brand" onClick={confirmarEliminarInsumo}>Eliminar</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Cambiar Usuario ── */}
      {modalUsername && (
        <Modal width={400} onClose={() => setModalUsername(null)}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Cambiar Usuario</h3>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-2)" }}>
            Usuario actual: <strong style={{ color: "var(--text-1)", fontFamily: "monospace" }}>@{modalUsername.username}</strong>
          </p>
          <Field label="Nuevo Usuario" required>
            <input
              id="seg-username-input"
              type="text"
              value={nuevoUsername}
              onChange={(e) => setNuevoUsername(e.target.value)}
              style={inputStyle()}
              placeholder="nuevo_usuario"
            />
          </Field>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalUsername(null)}>Cancelar</Button>
            <Button variant="brand" onClick={handleCambiarUsername}>Guardar</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Cambiar Contraseña ── */}
      {modalPassword && (
        <Modal width={400} onClose={() => setModalPassword(null)}>
          <h3 style={{ margin: "0 0 12px", fontSize: 16, fontWeight: 700, color: "var(--text-1)" }}>Cambiar Contraseña</h3>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-2)" }}>
            Usuario: <strong style={{ color: "var(--text-1)", fontFamily: "monospace" }}>@{modalPassword.username}</strong>
          </p>
          <Field label="Nueva Contraseña" required>
            <input
              id="seg-password-input"
              type="password"
              value={nuevaPassword}
              onChange={(e) => setNuevaPassword(e.target.value)}
              style={inputStyle()}
              placeholder="Mínimo 8 caracteres"
            />
          </Field>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 20 }}>
            <Button variant="brand-outline" onClick={() => setModalPassword(null)}>Cancelar</Button>
            <Button variant="brand" onClick={handleCambiarPassword}>Guardar</Button>
          </div>
        </Modal>
      )}

      {/* ── Modal: Detalle de auditoría ── */}
      <DetalleAuditoriaModal auditoria={auditoriaDetalle} onClose={() => setAuditoriaDetalle(null)} />

    </div>
  );
}
