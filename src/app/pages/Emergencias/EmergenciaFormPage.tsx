import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  X, ArrowLeft, Lock, Phone, User, MapPin, ChevronDown, Truck, Heart, Loader2, Package, AlertTriangle,
} from "lucide-react";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";
import { DraftBanner } from "@/app/components/ui/DraftBanner";
import { SolicitarEdicionModal } from "@/app/components/SolicitarEdicionModal";
import { useFormDraft } from "@/hooks/useFormDraft";
import { useSubmitLock } from "@/hooks/useSubmitLock";
import { DRAFT_SCHEMA_VERSION, readDraftValue } from "@/services/drafts/draftRegistry";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { focusFirstInvalidField } from "@/app/components/ui/fieldError";
import { useEmergencias } from "@/hooks/useEmergencias";
import { useAuth } from "@/context/AuthContext";
import { usePermisos } from "@/hooks/usePermisos";
import { vehiculosService } from "@/services/vehiculosService";
import { emergenciaService, type AsignacionEmergencia } from "@/services/emergenciaService";
import { getInsumos, type InsumoCatalogo } from "@/services/configuracionService";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import type { PersonalAsignado } from "@/types/emergencia";
import type { SolicitudEdicion } from "@/types/solicitudEdicion";
import type { Vehiculo } from "@/types/vehiculos";

type Mode = "create" | "edit";

export interface AsignacionPrefill {
  asignacionId?: number;
  vehiculoId: number;
  tipoServicio?: string;
  pilotoPersonalId?: string | null;
  pilotoNombre: string;
  pilotoRolServicioId?: number | null;
  camilleroPersonalId?: string | null;
  camilleroNombre: string;
  camilleroRolServicioId?: number | null;
}

interface Props {
  mode: Mode;
  serviceId?: number;
  initialAssignment?: AsignacionPrefill | null;
  onClose: () => void;
  onSaved?: () => void;
}

const sectionLabel: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: "var(--text-3)",
  marginBottom: 8,
  display: "flex",
  alignItems: "center",
  gap: 4,
};

const inputBase: React.CSSProperties = {
  backgroundColor: "var(--bg-input)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  color: "var(--text-1)",
  fontSize: 14,
  padding: "8px 12px",
  width: "100%",
  outline: "none",
  boxSizing: "border-box",
  fontFamily: "inherit",
  transition: "border-color 0.2s, box-shadow 0.2s",
};

const selectBase: React.CSSProperties = {
  ...inputBase,
  appearance: "none",
  WebkitAppearance: "none",
  backgroundImage: "none",
  cursor: "pointer",
};

const errorField = (bad?: boolean): React.CSSProperties =>
  bad
    ? {
        border: "1px solid var(--brand-500)",
        boxShadow: "0 0 0 3px var(--red, var(--red))40",
      }
    : {};

const errorClass = (bad?: boolean): string | undefined => (bad ? "field-error-shake" : undefined);

const OpcionesGenero = ["Masculino", "Femenino"];

// Valor centinela para el destino cuando el paciente no fue trasladado a un
// hospital o centro asistencial (no es un id real de cat_hospitales).
const SIN_TRASLADO = "__sin_traslado__";

function getNow() {
  const now = new Date();
  return now.toTimeString().slice(0, 5);
}

function numOrUndefined(value: string): number | undefined {
  if (value === "") return undefined;
  const n = Number(value);
  return Number.isNaN(n) ? undefined : n;
}

function normalizeRol(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function nombreVehiculo(v: Vehiculo): string {
  return v.noUnidad || v.codigo || `${v.marca} ${v.modelo}`.trim();
}

interface PersonalSel {
  personalId: string | null;
  nombre: string;
  rolServicioId: number | null;
}

interface EmergenciaDraft {
  tipoSolicitud: "Telefónica" | "Personal";
  tiempoSalida: string;
  tiempoLlegada: string;
  tipoEmergenciaId: string;
  tiposAsistencia: string[];
  ubicacion: string;
  hospitalDestinoId: string;
  nombrePaciente: string;
  edad: string;
  genero: string;
  solicitante: string;
  acompanante: string;
  fallecido: boolean;
  domicilio: string;
  presionArterial: string;
  frecuenciaCardiaca: string;
  frecuenciaRespiratoria: string;
  saturacion: string;
  horaToma: string;
  estadoEntrega: string;
  vehiculoId: string;
  kilometrajeRecorrido: string;
  personalSeleccionado: PersonalSel[];
  resumen: string;
  fecha: string;
  insumos: { insumoId: number; cantidad: number }[];
}

export function EmergenciaFormPage({ mode, serviceId, initialAssignment, onClose, onSaved }: Props) {
  const isEdit = mode === "edit";
  const { catalogos, cargarCatalogos, getSiguienteIncidente, obtenerEmergencia, crearEmergencia, actualizarEmergencia, contarUsosHoyPorVehiculo } =
    useEmergencias();
  const { toast } = useAlert();
  const { user } = useAuth();
  const { emergencias: permisosEmergencias } = usePermisos();

  const [numeroIncidente, setNumeroIncidente] = useState("");
  const [tipoSolicitud, setTipoSolicitud] = useState<"Telefónica" | "Personal">("Telefónica");
  const [tiempoSalida, setTiempoSalida] = useState("");
  const [tiempoLlegada, setTiempoLlegada] = useState("");
  const [tipoEmergenciaId, setTipoEmergenciaId] = useState("");
  const [tipoEmergenciaTexto, setTipoEmergenciaTexto] = useState("");
  const [tiposAsistencia, setTiposAsistencia] = useState<string[]>([]);
  const [ubicacion, setUbicacion] = useState("");
  const [hospitalDestinoId, setHospitalDestinoId] = useState("");
  const [nombrePaciente, setNombrePaciente] = useState("");
  const [edad, setEdad] = useState("");
  const [genero, setGenero] = useState("");
  const [solicitante, setSolicitante] = useState("");
  const [acompanante, setAcompanante] = useState("");
  const [fallecido, setFallecido] = useState(false);
  const [domicilio, setDomicilio] = useState("");
  const [presionArterial, setPresionArterial] = useState("");
  const [frecuenciaCardiaca, setFrecuenciaCardiaca] = useState("");
  const [frecuenciaRespiratoria, setFrecuenciaRespiratoria] = useState("");
  const [saturacion, setSaturacion] = useState("");
  const [horaToma, setHoraToma] = useState(() => getNow());
  const [estadoEntrega, setEstadoEntrega] = useState("");
  const [vehiculoId, setVehiculoId] = useState("");
  const [kilometrajeRecorrido, setKilometrajeRecorrido] = useState("");
  const [vehiculoAnexo, setVehiculoAnexo] = useState<Vehiculo | null>(null);
  const [personalSeleccionado, setPersonalSeleccionado] = useState<PersonalSel[]>([]);
  const [personalBloqueado, setPersonalBloqueado] = useState(() => Boolean(initialAssignment) && !isEdit);
  const [tipoServicioBloqueado, setTipoServicioBloqueado] = useState(false);
  const [personalParaAgregar, setPersonalParaAgregar] = useState("");
  const [resumen, setResumen] = useState("");
  const [fecha, setFecha] = useState(() => guatemalaTodayISO());
  const [asignacionesPendientes, setAsignacionesPendientes] = useState<AsignacionEmergencia[]>([]);

  useEffect(() => {
    if (isEdit || initialAssignment?.asignacionId) return;
    let mounted = true;
    emergenciaService
      .getMisAsignaciones()
      .then((lista) => {
        if (mounted) setAsignacionesPendientes(lista);
      })
      .catch(() => {
        if (mounted) setAsignacionesPendientes([]);
      });
    return () => {
      mounted = false;
    };
  }, [isEdit, initialAssignment]);

  const asignacionPendienteFecha = useMemo(() => {
    if (isEdit || initialAssignment?.asignacionId) return null;
    const objetivo = fecha?.slice(0, 10);
    if (!objetivo) return null;
    return (
      asignacionesPendientes.find(
        (a) => !a.completadaEn && (a.fechaProgramada ?? a.createdAt).slice(0, 10) === objetivo,
      ) ?? null
    );
  }, [asignacionesPendientes, fecha, isEdit, initialAssignment]);
  const [insumos, setInsumos] = useState<{ insumoId: number; cantidad: number }[]>([]);
  const [itemsDisponibles, setItemsDisponibles] = useState<InsumoCatalogo[]>([]);

  const [errors, setErrors] = useState<Record<string, boolean>>({});
  const [personalMsg, setPersonalMsg] = useState("");
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [formuladoPorIdOriginal, setFormuladoPorIdOriginal] = useState<string | null>(null);
  const [creadoPorNombreOriginal, setCreadoPorNombreOriginal] = useState("");
  const [catalogosReady, setCatalogosReady] = useState(false);
  const [itemsReady, setItemsReady] = useState(false);
  const [draftNotice, setDraftNotice] = useState<string | null>(null);
  const [solicitudOpen, setSolicitudOpen] = useState(false);
  const restoredDraftRef = useRef<EmergenciaDraft | null>(null);
  const reconciledRef = useRef(false);
  const assignmentPrefillRef = useRef(false);
  const submitLock = useSubmitLock();
  const kmConfirmadoRef = useRef(false);
  const kmInputRef = useRef<HTMLInputElement | null>(null);
  const [kmAdvertencia, setKmAdvertencia] = useState<{ mensaje: string } | null>(null);

  const [usosHoy, setUsosHoy] = useState(0);
  const [signosAdvertenciaOpen, setSignosAdvertenciaOpen] = useState(false);
  const signosConfirmadoRef = useRef(false);
  const signosSectionRef = useRef<HTMLElement | null>(null);
  const presionInputRef = useRef<HTMLInputElement | null>(null);

  const [solicitudAprobada, setSolicitudAprobada] = useState<SolicitudEdicion | null>(null);
  const [verificandoSolicitud, setVerificandoSolicitud] = useState(isEdit);

  const puedeEditarPorPermiso = isEdit
    ? permisosEmergencias.editarPropia(formuladoPorIdOriginal)
    : permisosEmergencias.crear;

  const puedeEditar = isEdit
    ? puedeEditarPorPermiso || solicitudAprobada !== null
    : permisosEmergencias.crear;

  // "No fue trasladado" usa un valor centinela que no debe enviarse como id.
  const sinTrasladoHospital = !hospitalDestinoId || hospitalDestinoId === SIN_TRASLADO;

  useEffect(() => {
    if (!isEdit || !serviceId) {
      setVerificandoSolicitud(false);
      return;
    }

    if (puedeEditarPorPermiso) {
      setSolicitudAprobada(null);
      setVerificandoSolicitud(false);
      return;
    }

    let activo = true;
    setVerificandoSolicitud(true);
    solicitudEdicionService
      .misSolicitudes()
      .then((lista) => {
        if (!activo) return;
        const ahora = Date.now();
        const aprobada = lista.find(
          (s) =>
            s.modulo === "emergencias" &&
            s.entidadId === serviceId &&
            s.estado === "Aprobada" &&
            (!s.expiraEn || new Date(s.expiraEn).getTime() > ahora)
        );
        setSolicitudAprobada(aprobada ?? null);
      })
      .catch(() => {
        if (activo) setSolicitudAprobada(null);
      })
      .finally(() => {
        if (activo) setVerificandoSolicitud(false);
      });

    return () => {
      activo = false;
    };
  }, [isEdit, serviceId, puedeEditarPorPermiso]);

  useEffect(() => {
    if (isEdit && !loading && !verificandoSolicitud && !puedeEditar && serviceId) {
      setSolicitudOpen(true);
    }
  }, [isEdit, loading, verificandoSolicitud, puedeEditar, serviceId]);

  const [baselineDraft, setBaselineDraft] = useState<EmergenciaDraft | null>(null);

  const draftValue = useMemo<EmergenciaDraft>(
    () => ({
      tipoSolicitud,
      tiempoSalida,
      tiempoLlegada,
      tipoEmergenciaId,
      tiposAsistencia,
      ubicacion,
      hospitalDestinoId,
      nombrePaciente,
      edad,
      genero,
      solicitante,
      acompanante,
      fallecido,
      domicilio,
      presionArterial,
      frecuenciaCardiaca,
      frecuenciaRespiratoria,
      saturacion,
      horaToma,
      estadoEntrega,
      vehiculoId,
      kilometrajeRecorrido,
      personalSeleccionado,
      resumen,
      fecha,
      insumos,
    }),
    [
      tipoSolicitud,
      tiempoSalida,
      tiempoLlegada,
      tipoEmergenciaId,
      tiposAsistencia,
      ubicacion,
      hospitalDestinoId,
      nombrePaciente,
      edad,
      genero,
      solicitante,
      acompanante,
      fallecido,
      domicilio,
      presionArterial,
      frecuenciaCardiaca,
      frecuenciaRespiratoria,
      saturacion,
      horaToma,
      estadoEntrega,
      vehiculoId,
      kilometrajeRecorrido,
      personalSeleccionado,
      resumen,
      fecha,
      insumos,
    ]
  );

  const draftKey = isEdit && serviceId ? `emergencia.edit.${serviceId}` : "emergencia.create";
  const draftDirty = useMemo(
    () => Boolean(baselineDraft) && JSON.stringify(draftValue) !== JSON.stringify(baselineDraft),
    [draftValue, baselineDraft]
  );

  const { draft, savedAt, online, save, clear } = useFormDraft<EmergenciaDraft>(draftKey, {
    module: "emergencias",
    label: isEdit ? "Editar emergencia" : "Nueva emergencia",
    entityId: isEdit && serviceId ? String(serviceId) : null,
    username: user?.username ?? null,
    dirty: draftDirty,
    version: DRAFT_SCHEMA_VERSION,
  });

  const applyDraftToState = useCallback((d: EmergenciaDraft) => {
    setTipoSolicitud(d.tipoSolicitud);
    setTiempoSalida(d.tiempoSalida);
    setTiempoLlegada(d.tiempoLlegada);
    setTipoEmergenciaId(d.tipoEmergenciaId);
    setTiposAsistencia(d.tiposAsistencia);
    setUbicacion(d.ubicacion);
    setHospitalDestinoId(d.hospitalDestinoId);
    setNombrePaciente(d.nombrePaciente);
    setEdad(d.edad);
    setGenero(d.genero);
    setSolicitante(d.solicitante);
    setAcompanante(d.acompanante);
    setFallecido(d.fallecido);
    setDomicilio(d.domicilio);
    setPresionArterial(d.presionArterial);
    setFrecuenciaCardiaca(d.frecuenciaCardiaca);
    setFrecuenciaRespiratoria(d.frecuenciaRespiratoria);
    setSaturacion(d.saturacion);
    setHoraToma(d.horaToma);
    setEstadoEntrega(d.estadoEntrega);
    setVehiculoId(d.vehiculoId);
    setKilometrajeRecorrido(d.kilometrajeRecorrido ?? "");
    setPersonalSeleccionado(d.personalSeleccionado);
    setResumen(d.resumen);
    setFecha(d.fecha);
    setInsumos(d.insumos);
  }, []);

  useEffect(() => {
    if (isEdit) return;
    setBaselineDraft({ ...draftValue });
    const saved = readDraftValue<EmergenciaDraft>("emergencia.create", DRAFT_SCHEMA_VERSION);
    if (saved) {
      restoredDraftRef.current = saved;
      applyDraftToState(saved);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!baselineDraft) return;
    if (!draftDirty) {
      clear();
      return;
    }
    save(draftValue);
  }, [draftValue, draftDirty, baselineDraft, save, clear]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await cargarCatalogos();
        if (mounted) setCatalogosReady(true);

        if (mounted && !isEdit && initialAssignment && !assignmentPrefillRef.current) {
          assignmentPrefillRef.current = true;
          setVehiculoId(String(initialAssignment.vehiculoId));
          setPersonalSeleccionado([
            {
              personalId: initialAssignment.pilotoPersonalId ?? null,
              nombre: initialAssignment.pilotoNombre,
              rolServicioId: initialAssignment.pilotoRolServicioId ?? null,
            },
            {
              personalId: initialAssignment.camilleroPersonalId ?? null,
              nombre: initialAssignment.camilleroNombre,
              rolServicioId: initialAssignment.camilleroRolServicioId ?? null,
            },
          ]);
          setPersonalBloqueado(true);
          setErrors((prev) => ({ ...prev, vehiculoId: false, personalAsignado: false }));
          vehiculosService
            .getVehiculoById(initialAssignment.vehiculoId)
            .then((v) => {
              if (mounted && v) setVehiculoAnexo(v);
            })
            .catch(() => undefined);
        }

      if (isEdit && serviceId) {
        const em = await obtenerEmergencia(serviceId);
        if (mounted && em) {
          setNumeroIncidente(em.numeroIncidente);
          setFormuladoPorIdOriginal(em.formuladoPorId ?? null);
          setCreadoPorNombreOriginal(em.creadoPorNombre ?? "");

          if (em.vehiculoId) {
            const anexo = await vehiculosService.getVehiculoById(em.vehiculoId).catch(() => null);
            if (mounted) setVehiculoAnexo(anexo);
          }

          const ins = em.insumosUtilizados ?? [];
          if (!mounted) return;

          const serverDraft: EmergenciaDraft = {
            tipoSolicitud: em.solicitudTipo === "Personal" ? "Personal" : "Telefónica",
            tiempoSalida: em.horaSalida ?? "",
            tiempoLlegada: em.horaEntrada ?? "",
            tipoEmergenciaId: em.tipoEmergenciaId ? String(em.tipoEmergenciaId) : "",
            tiposAsistencia: em.tiposAsistencia ?? [],
            ubicacion: em.ubicacion ?? "",
            hospitalDestinoId: em.hospitalDestinoId ? String(em.hospitalDestinoId) : "",
            nombrePaciente: em.paciente ?? "",
            edad: em.edad ? String(em.edad) : "",
            genero: em.genero === "No especificado" ? "" : (em.genero ?? ""),
            solicitante: em.solicitante ?? "",
            acompanante: em.acompanante ?? "",
            fallecido: em.fallecio ?? false,
            domicilio: em.domicilio ?? "",
            presionArterial: em.signosVitales?.presionArterial ?? "",
            frecuenciaCardiaca:
              em.signosVitales?.frecuenciaCardiaca != null
                ? String(em.signosVitales.frecuenciaCardiaca)
                : "",
            frecuenciaRespiratoria:
              em.signosVitales?.frecuenciaRespiratoria != null
                ? String(em.signosVitales.frecuenciaRespiratoria)
                : "",
            saturacion:
              em.signosVitales?.saturacionOxigeno != null ? String(em.signosVitales.saturacionOxigeno) : "",
            horaToma: em.signosVitales?.horaToma ?? getNow(),
            estadoEntrega: em.estadoEntrega ?? "",
            vehiculoId: em.vehiculoId ? String(em.vehiculoId) : "",
            kilometrajeRecorrido: em.kilometrajeRecorrido != null ? String(em.kilometrajeRecorrido) : "",
            personalSeleccionado: (em.personalAsignado ?? []).map((p) => ({
              personalId: p.personalId ?? null,
              nombre: p.nombrePersonal,
              rolServicioId: p.rolServicioId ?? null,
            })),
            resumen: em.resumen ?? "",
            fecha: em.fecha ? em.fecha.split("T")[0] : guatemalaTodayISO(),
            insumos: (ins ?? []).map((x) => ({ insumoId: x.insumoId, cantidad: x.cantidad })),
          };

          setBaselineDraft(serverDraft);
          applyDraftToState(serverDraft);
        } else if (mounted) {
          toast.error("No se pudo cargar la emergencia. Verifica que el registro exista e intente de nuevo.");
        }
      } else {
        const correlativo = await getSiguienteIncidente();
        if (mounted && correlativo) setNumeroIncidente(correlativo);
      }

      } catch (error) {
        console.error("Error cargando la emergencia:", error);
        if (mounted) toast.error("No se pudo cargar la emergencia.");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [isEdit, serviceId, initialAssignment, cargarCatalogos, obtenerEmergencia, getSiguienteIncidente, applyDraftToState]);

  useEffect(() => {
    let mounted = true;
    getInsumos()
      .then((r) => {
        if (mounted) {
          setItemsDisponibles(r ?? []);
          setItemsReady(true);
        }
      })
      .catch(() => {
        if (mounted) {
          setItemsDisponibles([]);
          setItemsReady(true);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Al restaurar un borrador se reconcilia contra los catálogos y el stock
  // actuales del servidor: el vehículo pudo quedar en servicio, el insumo pudo
  // agotarse o un bombero pudo quedar inactivo por acción de otro usuario.
  useEffect(() => {
    if (isEdit || reconciledRef.current) return;
    const restored = restoredDraftRef.current;
    if (!restored || !catalogosReady || !itemsReady) return;

    reconciledRef.current = true;
    restoredDraftRef.current = null;

    const corregido: EmergenciaDraft = { ...restored };
    const cambios: string[] = [];
    const camposInvalidos: Record<string, boolean> = {};

    if (corregido.vehiculoId) {
      const sigueDisponible = catalogos.vehiculosDisponibles.some(
        (v) => String(v.vehiculoId) === corregido.vehiculoId
      );
      if (!sigueDisponible) {
        corregido.vehiculoId = "";
        camposInvalidos.vehiculoId = true;
        cambios.push("el vehículo ya no está disponible (puede estar en servicio)");
      }
    }

    if (
      corregido.tipoEmergenciaId &&
      !catalogos.tiposEmergencia.some((t) => String(t.id) === corregido.tipoEmergenciaId)
    ) {
      corregido.tipoEmergenciaId = "";
      camposInvalidos.tipoEmergenciaId = true;
      cambios.push("el tipo de emergencia ya no existe");
    }

    if (
      corregido.hospitalDestinoId &&
      corregido.hospitalDestinoId !== SIN_TRASLADO &&
      !catalogos.hospitales.some((h) => String(h.id) === corregido.hospitalDestinoId)
    ) {
      corregido.hospitalDestinoId = "";
      camposInvalidos.hospitalDestinoId = true;
      cambios.push("el hospital seleccionado ya no existe");
    }

    const personalValido = corregido.personalSeleccionado.filter(
      (p) => !p.personalId || catalogos.personal.some((x) => x.personalId === p.personalId)
    );
    if (personalValido.length !== corregido.personalSeleccionado.length) {
      corregido.personalSeleccionado = personalValido;
      camposInvalidos.personalAsignado = true;
      cambios.push("se quitaron bomberos que ya no están disponibles");
    }

    const insumosValidos = corregido.insumos.filter((ins) =>
      itemsDisponibles.some((x) => x.id === ins.insumoId)
    );

    const insumosCambiaron = insumosValidos.length !== corregido.insumos.length;
    if (insumosCambiaron) {
      corregido.insumos = insumosValidos;
      camposInvalidos.insumos = true;
      cambios.push("se quitaron insumos que ya no existen");
    }

    if (cambios.length === 0) return;

    applyDraftToState(corregido);
    if (Object.keys(camposInvalidos).length > 0) {
      setErrors((prev) => ({ ...prev, ...camposInvalidos }));
    }
    const aviso = `Actualizamos tu borrador porque ${cambios.join(", ")}. Revisa los campos marcados antes de guardar.`;
    setDraftNotice(aviso);
    toast.warning(aviso);
    // El efecto de guardado persiste el borrador ya corregido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, catalogosReady, itemsReady, catalogos, itemsDisponibles]);

  useEffect(() => {
    if (!tipoEmergenciaId) return;
    const match = catalogos.tiposEmergencia.find((t) => String(t.id) === tipoEmergenciaId);
    if (match && match.nombre !== tipoEmergenciaTexto) {
      setTipoEmergenciaTexto(match.nombre);
    }
  }, [tipoEmergenciaId, catalogos.tiposEmergencia, tipoEmergenciaTexto]);

  useEffect(() => {
    if (isEdit || !initialAssignment?.tipoServicio || !catalogosReady || tipoServicioBloqueado) return;
    const tipoAsignado = initialAssignment.tipoServicio.trim().toLowerCase();
    const match = catalogos.tiposEmergencia.find(
      (t) => t.nombre.trim().toLowerCase() === tipoAsignado,
    );
    if (!match) return;
    setTipoServicioBloqueado(true);
    setTipoEmergenciaId(String(match.id));
    setTipoEmergenciaTexto(match.nombre);
    setErrors((prev) => ({ ...prev, tipoEmergenciaId: false }));
  }, [isEdit, initialAssignment, catalogosReady, tipoServicioBloqueado, catalogos.tiposEmergencia]);

  function togglePersonal(personalId: string, nombre: string) {
    if (personalBloqueado) return;
    setPersonalSeleccionado((prev) => {
      const existe = prev.find((p) => p.personalId === personalId);
      if (existe) return prev.filter((p) => p.personalId !== personalId);
      const rolDefault = catalogos.rolesServicio[0]?.id ?? null;
      return [...prev, { personalId, nombre, rolServicioId: rolDefault }];
    });
    setErrors((prev) => ({ ...prev, personalAsignado: false }));
    setPersonalMsg("");
  }

  function setRolPersonal(personalId: string, rolServicioId: number | null) {
    if (personalBloqueado) return;
    setPersonalSeleccionado((prev) =>
      prev.map((p) => (p.personalId === personalId ? { ...p, rolServicioId } : p))
    );
    setErrors((prev) => ({ ...prev, personalAsignado: false }));
    setPersonalMsg("");
  }

  const selectedIds = new Set(personalSeleccionado.map((p) => p.personalId));

  const personalLista = useMemo(() => {
    const base = catalogos.personal;
    const ids = new Set(base.map((p) => p.personalId));
    const extra = personalSeleccionado
      .filter((s) => s.personalId && !ids.has(s.personalId))
      .map((s) => ({
        personalId: s.personalId as string,
        codigo: "",
        codigoBombero: null,
        nombreCompleto: s.nombre,
        rangoNombre: null,
        estado: false,
      }));
    return [...base, ...extra];
  }, [catalogos.personal, personalSeleccionado]);

  const personalDisponibleParaAgregar = useMemo(
    () => personalLista.filter((p) => !selectedIds.has(p.personalId)),
    [personalLista, selectedIds]
  );

  const vehiculosOpciones = useMemo(() => {
    const base = catalogos.vehiculosDisponibles;
    if (!vehiculoAnexo || base.some((v) => v.vehiculoId === vehiculoAnexo.vehiculoId)) return base;
    return [...base, vehiculoAnexo];
  }, [catalogos.vehiculosDisponibles, vehiculoAnexo]);

  const vehiculoSeleccionado = useMemo(() => {
    if (!vehiculoId) return null;
    return vehiculosOpciones.find((v) => String(v.vehiculoId) === vehiculoId) ?? null;
  }, [vehiculoId, vehiculosOpciones]);

  const odometroActual = vehiculoSeleccionado?.kilometraje ?? 0;
  const proximoServicio = vehiculoSeleccionado?.kilometrajeProximoServicio ?? null;
  const kmRecorridoNum = Number(kilometrajeRecorrido);
  const kmRecorridoValido =
    kilometrajeRecorrido !== "" && !Number.isNaN(kmRecorridoNum) && kmRecorridoNum >= 0;
  const odometroFinal = kmRecorridoValido ? odometroActual + kmRecorridoNum : null;

  function buildKmAdvertencia(): { mensaje: string } | null {
    if (!vehiculoSeleccionado || !kmRecorridoValido || kmRecorridoNum <= 0 || odometroFinal == null) {
      return null;
    }
    if (proximoServicio == null || odometroFinal <= proximoServicio) {
      return null;
    }
    const nombre = nombreVehiculo(vehiculoSeleccionado);
    return {
      mensaje: `La unidad ${nombre} sobrepasa el kilometraje de su próximo servicio con el recorrido ingresado. Recomendación: realizar mantenimiento.`,
    };
  }

  // Si cambia la unidad o el kilometraje, se vuelve a pedir confirmación en el
  // siguiente intento de guardado (evita confirmar una vez y reutilizarla).
  useEffect(() => {
    kmConfirmadoRef.current = false;
  }, [kilometrajeRecorrido, vehiculoId]);

  // Recordatorio de variación de unidades: cuenta los servicios de hoy de la
  // unidad seleccionada (fecha de Guatemala). No bloquea el guardado.
  useEffect(() => {
    let cancelado = false;
    const v = vehiculoSeleccionado;
    if (!v) {
      setUsosHoy(0);
      return;
    }
    contarUsosHoyPorVehiculo(v.vehiculoId, nombreVehiculo(v))
      .then((n) => {
        if (cancelado) return;
        const esRegistroActual =
          isEdit && vehiculoAnexo?.vehiculoId === v.vehiculoId && fecha === guatemalaTodayISO();
        setUsosHoy(Math.max(0, n - (esRegistroActual ? 1 : 0)));
      })
      .catch(() => {
        if (!cancelado) setUsosHoy(0);
      });
    return () => {
      cancelado = true;
    };
  }, [vehiculoSeleccionado, isEdit, vehiculoAnexo, fecha, contarUsosHoyPorVehiculo]);

  // Si cambian los signos vitales o el estado de fallecido, se vuelve a pedir la
  // recomendación en el siguiente intento de guardado.
  useEffect(() => {
    signosConfirmadoRef.current = false;
  }, [presionArterial, frecuenciaCardiaca, frecuenciaRespiratoria, saturacion, fallecido]);

  function signosVitalesVacios(): boolean {
    return (
      presionArterial.trim() === "" &&
      frecuenciaCardiaca.trim() === "" &&
      frecuenciaRespiratoria.trim() === "" &&
      saturacion.trim() === ""
    );
  }

  function continuarSinSignos() {
    signosConfirmadoRef.current = true;
    setSignosAdvertenciaOpen(false);
    void handleSubmit();
  }

  function irASignosVitales() {
    setSignosAdvertenciaOpen(false);
    signosSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    presionInputRef.current?.focus();
  }

  function confirmarKilometraje() {
    kmConfirmadoRef.current = true;
    setKmAdvertencia(null);
    void handleSubmit();
  }

  function corregirKilometraje() {
    kmConfirmadoRef.current = false;
    setKmAdvertencia(null);
    kmInputRef.current?.focus();
  }

  async function handleSubmit() {
    if (!puedeEditar) {
      toast.warning("Solo el creador de la emergencia o un administrador pueden modificarla.");
      return;
    }
    if (asignacionPendienteFecha) {
      toast.warning(
        `Tienes una asignación pendiente para esta fecha (unidad ${asignacionPendienteFecha.unidad}, servicio ${asignacionPendienteFecha.tipoServicio}). Regístrala desde tu asignación en lugar de crear una emergencia libre.`,
      );
      return;
    }
    const newErrors: Record<string, boolean> = {};
    let personalErrorMsg = "";

    if (!tipoEmergenciaId) newErrors.tipoEmergenciaId = true;
    if (tiposAsistencia.length === 0) newErrors.tiposAsistencia = true;
    if (!ubicacion.trim()) newErrors.ubicacion = true;
    if (!hospitalDestinoId) newErrors.hospitalDestinoId = true;
    if (!vehiculoId) newErrors.vehiculoId = true;
    if (!estadoEntrega.trim()) newErrors.estadoEntrega = true;

    // En "Llamadas falsas" los datos del paciente son opcionales. En el resto,
    // Nombre, Edad, Género y Solicitante son obligatorios.
    const esLlamadaFalsa = /llamadas?\s*falsas?/.test(normalizeRol(tipoEmergenciaTexto));
    if (!esLlamadaFalsa) {
      if (!nombrePaciente.trim()) newErrors.nombrePaciente = true;
      if (!edad.trim()) newErrors.edad = true;
      if (!genero.trim()) newErrors.genero = true;
      if (!solicitante.trim()) newErrors.solicitante = true;
    }

    const kmRecorridoNum = Number(kilometrajeRecorrido);
    if (kilometrajeRecorrido !== "" && (Number.isNaN(kmRecorridoNum) || kmRecorridoNum < 0)) {
      newErrors.kilometrajeRecorrido = true;
    }
    if (!esLlamadaFalsa && (kilometrajeRecorrido.trim() === "" || Number.isNaN(kmRecorridoNum) || kmRecorridoNum <= 0)) {
      newErrors.kilometrajeRecorrido = true;
    }

    const edadNum = Number(edad);
    if (edad && (Number.isNaN(edadNum) || edadNum < 0 || edadNum > 120)) newErrors.edad = true;

    const fc = Number(frecuenciaCardiaca);
    if (frecuenciaCardiaca !== "" && (Number.isNaN(fc) || fc < 0 || fc > 250)) newErrors.frecuenciaCardiaca = true;

    const fr = Number(frecuenciaRespiratoria);
    if (frecuenciaRespiratoria !== "" && (Number.isNaN(fr) || fr < 0 || fr > 100)) newErrors.frecuenciaRespiratoria = true;

    const sat = Number(saturacion);
    if (saturacion !== "" && (Number.isNaN(sat) || sat < 0 || sat > 100)) newErrors.saturacion = true;

    const idPiloto = catalogos.rolesServicio.find((r) => normalizeRol(r.nombre) === "piloto")?.id ?? null;
    const idCamillero = catalogos.rolesServicio.find((r) => normalizeRol(r.nombre) === "camillero")?.id ?? null;
    const idSocorrista = catalogos.rolesServicio.find((r) => normalizeRol(r.nombre) === "socorrista")?.id ?? null;
    const rolesSel = personalSeleccionado.map((p) => p.rolServicioId);
    const tienePiloto = idPiloto != null && rolesSel.includes(idPiloto);
    const tieneAcompanante =
      (idCamillero != null && rolesSel.includes(idCamillero)) ||
      (idSocorrista != null && rolesSel.includes(idSocorrista));
    const exigePiloto = idPiloto != null;
    const exigeAcompanante = idCamillero != null || idSocorrista != null;
    const faltaRol = personalSeleccionado.some((p) => p.rolServicioId == null);

    if (personalSeleccionado.length === 0) {
      newErrors.personalAsignado = true;
      personalErrorMsg = "Debe asignar el personal que atendió la emergencia.";
    } else if (personalSeleccionado.length < 2) {
      newErrors.personalAsignado = true;
      personalErrorMsg = "Debe asignar al menos 2 personas.";
    } else if (faltaRol) {
      newErrors.personalAsignado = true;
      personalErrorMsg = "Asigna un rol a cada persona asignada.";
    } else if (exigePiloto && !tienePiloto) {
      newErrors.personalAsignado = true;
      personalErrorMsg = "El personal asignado debe incluir un Piloto.";
    } else if (exigeAcompanante && !tieneAcompanante) {
      newErrors.personalAsignado = true;
      personalErrorMsg = "El personal asignado debe incluir un acompañante (Camillero o Socorrista).";
    }

    setPersonalMsg(personalErrorMsg);

    if (Object.keys(newErrors).length > 0) {
      setErrors(newErrors);
      toast.warning(personalErrorMsg || "Complete los datos obligatorios marcados en rojo.");
      window.setTimeout(() => focusFirstInvalidField(), 50);
      return;
    }

    // Recomendación (no obligatoria) de signos vitales. Se omite si el paciente
    // falleció y no bloquea el guardado: el usuario puede continuar sin ellos.
    if (!fallecido && !signosConfirmadoRef.current && signosVitalesVacios()) {
      setSignosAdvertenciaOpen(true);
      return;
    }

    if (!kmConfirmadoRef.current) {
      const adv = buildKmAdvertencia();
      if (adv) {
        setKmAdvertencia(adv);
        return;
      }
    }

    if (!submitLock.tryLock()) return;
    setSubmitting(true);
    try {
      // Revalidación contra el estado actual del servidor: otro usuario pudo
      // tomar el vehículo, agotar un insumo o desactivar a un bombero.
      const [vehiculosFresh, personalFresh, itemsFresh] = await Promise.all([
        emergenciaService.getVehiculosDisponibles(),
        emergenciaService.getPersonalDisponible(),
        getInsumos(),
      ]);

      const erroresFrescos: Record<string, boolean> = {};
      const vehiculoOriginalId = isEdit && vehiculoAnexo ? String(vehiculoAnexo.vehiculoId) : null;

      if (
        vehiculoId &&
        vehiculoId !== vehiculoOriginalId &&
        !vehiculosFresh.some((v) => String(v.vehiculoId) === vehiculoId)
      ) {
        erroresFrescos.vehiculoId = true;
        toast.warning("El vehículo seleccionado ya está en servicio o no está operativo. Elige otro vehículo.");
      }

      if (
        personalSeleccionado.some(
          (p) => p.personalId && !personalFresh.some((x) => x.personalId === p.personalId)
        )
      ) {
        erroresFrescos.personalAsignado = true;
        toast.warning("Uno de los bomberos asignados ya no está disponible. Actualiza el personal.");
      }

      const insumoInvalido = insumos.find((ins) => {
        return ins.insumoId > 0 && !itemsFresh.some((x) => x.id === ins.insumoId);
      });
      if (insumoInvalido) {
        erroresFrescos.insumos = true;
        toast.warning("Uno de los insumos seleccionados ya no existe. Quítalo del detalle.");
      }

      if (Object.keys(erroresFrescos).length > 0) {
        setErrors((prev) => ({ ...prev, ...erroresFrescos }));
        window.setTimeout(() => focusFirstInvalidField(), 50);
        return;
      }

      const personalAsignado: PersonalAsignado[] = personalSeleccionado.map((p) => ({
        personalId: p.personalId ?? null,
        nombrePersonal: p.nombre,
        rolServicioId: p.rolServicioId,
      }));

      const dto = {
        numeroIncidente,
        fecha,
        horaSalida: tiempoSalida || undefined,
        horaEntrada: tiempoLlegada || undefined,
        solicitudTipo: tipoSolicitud,
        tipoEmergenciaId: Number(tipoEmergenciaId),
        tiposAsistencia,
        ubicacion: ubicacion.trim(),
        hospitalDestinoId: sinTrasladoHospital ? undefined : Number(hospitalDestinoId),
        paciente: nombrePaciente.trim(),
        edad: edadNum || undefined,
        genero: genero || undefined,
        solicitante: solicitante || undefined,
        acompanante: acompanante || undefined,
        fallecio: fallecido,
        domicilio: domicilio || undefined,
        estadoEntrega: estadoEntrega || undefined,
        vehiculoId: Number(vehiculoId),
        kilometrajeRecorrido: kilometrajeRecorrido !== "" ? Number(kilometrajeRecorrido) : undefined,
        formuladoPorId: isEdit ? (formuladoPorIdOriginal ?? undefined) : (user?.personalId ?? undefined),
        creadoPorNombre: isEdit
          ? (creadoPorNombreOriginal || undefined)
          : (user?.name || user?.username || undefined),
        personalAsignado,
        signosVitales: {
          presionArterial: presionArterial || undefined,
          frecuenciaCardiaca: numOrUndefined(frecuenciaCardiaca),
          frecuenciaRespiratoria: numOrUndefined(frecuenciaRespiratoria),
          saturacionOxigeno: numOrUndefined(saturacion),
          horaToma,
        },
        resumen: resumen || undefined,
        asignacionId: !isEdit ? initialAssignment?.asignacionId : undefined,
        insumosUtilizados: insumos
          .filter((i) => i.insumoId > 0 && i.cantidad > 0)
          .map((i) => ({ insumoId: i.insumoId, cantidad: i.cantidad })),
      };

      if (isEdit && serviceId) {
        const actualizada = await actualizarEmergencia(serviceId, dto);
        if (actualizada) {
          if (solicitudAprobada) {
            try {
              const consumo = await solicitudEdicionService.consumir("emergencias", serviceId);
              if (consumo?.exito) {
                setSolicitudAprobada(null);
                toast.success("Edición autorizada utilizada. Se consumió la única edición disponible.");
              }
            } catch {
              // El cambio ya se guardó; el consumo se valida en el siguiente intento.
            }
          }
          toast.success(`Incidente ${actualizada.numeroIncidente} actualizado exitosamente`);
          clear();
          onSaved?.();
          onClose();
        } else {
          toast.error("No se pudieron guardar los cambios. Revisa los datos e intenta de nuevo.");
        }
      } else {
        const resultado = await crearEmergencia(dto);
        if (resultado && resultado.exito) {
          toast.success(`Incidente ${resultado.numeroIncidente} registrado exitosamente`);
          clear();
          onSaved?.();
          onClose();
        } else {
          toast.error("No se pudo registrar la emergencia. Revisa los datos e intenta de nuevo.");
        }
      }
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo registrar la emergencia. Revisa los datos e intenta de nuevo."));
    } finally {
      setSubmitting(false);
      submitLock.unlock();
    }
  }

  function handleCancel() {
    clear();
    onClose();
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50">
        <div className="rounded-2xl p-10 flex flex-col items-center gap-4" style={{ background: "var(--bg-card)" }}>
          <Loader2 className="w-8 h-8 animate-spin" style={{ color: "var(--red)" }} />
          <span style={{ color: "var(--text-2)", fontSize: 14 }}>Cargando emergencia…</span>
        </div>
      </div>
    );
  }

  const titulo = isEdit ? `Editar Emergencia — ${numeroIncidente}` : "Registrar Emergencia";

  return (
    <>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          maxHeight: "90vh",
          overflow: "hidden",
          background: "var(--bg-card)",
          borderRadius: 24,
        }}
      >
        {/* Sticky header */}
        <div
          style={{
            background: "var(--bg-input)",
            padding: "16px 24px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <button
              onClick={handleCancel}
              style={{
                background: "transparent",
                border: "none",
                cursor: "pointer",
                padding: 4,
                color: "var(--text-2)",
                display: "flex",
                alignItems: "center",
              }}
              aria-label="Volver"
            >
              <ArrowLeft style={{ width: 20, height: 20 }} />
            </button>
            <div style={{ width: 3, height: 24, borderRadius: 2, background: "var(--red)" }} />
            <h1
              style={{
                fontFamily: "Manrope, sans-serif",
                fontSize: 16,
                fontWeight: 700,
                color: "var(--text-1)",
                margin: 0,
              }}
            >
              {titulo}
            </h1>
          </div>
          <button
            onClick={handleCancel}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              padding: 4,
              color: "var(--text-2)",
              display: "flex",
              alignItems: "center",
            }}
            aria-label="Cerrar"
          >
            <X style={{ width: 20, height: 20 }} />
          </button>
        </div>

        {/* Scrollable body */}
        <div
          style={{
            overflowY: "auto",
            padding: "24px",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 20,
          }}
        >
          <DraftBanner
            draft={draft}
            online={online}
            onDiscard={() => {
              clear();
              setDraftNotice(null);
            }}
            savedAt={savedAt}
            notice={draftNotice}
          />

          {asignacionPendienteFecha && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 10,
                padding: "12px 14px",
                borderRadius: 12,
                border: "1px solid var(--red)",
                background: "color-mix(in srgb, var(--red) 12%, transparent)",
                color: "var(--text-1)",
                fontSize: 13,
                lineHeight: 1.5,
              }}
            >
              <AlertTriangle style={{ width: 18, height: 18, color: "var(--red)", flexShrink: 0, marginTop: 1 }} />
              <div>
                <strong>Asignación pendiente para esta fecha.</strong> Unidad{" "}
                <strong>{asignacionPendienteFecha.unidad}</strong>, servicio{" "}
                <strong>{asignacionPendienteFecha.tipoServicio}</strong>. Registra el servicio desde tu
                asignación pendiente para poder guardar esta emergencia.
              </div>
            </div>
          )}

          {/* 1. Código de Emergencia */}
          <section>
            <p style={sectionLabel}>Código de Emergencia</p>
            <div style={{ position: "relative" }}>
              <Lock
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 15,
                  height: 15,
                  color: "var(--text-3)",
                  pointerEvents: "none",
                }}
              />
              <input
                readOnly
                value={numeroIncidente}
                style={{ ...inputBase, paddingLeft: 32, color: "var(--text-3)", cursor: "default" }}
              />
            </div>
          </section>

          {/* 2. Tipo de Solicitud */}
          <section>
            <p style={sectionLabel}>Tipo de Solicitud</p>
            <div style={{ display: "flex", gap: 8 }}>
              {(["Telefónica", "Personal"] as const).map((tipo) => {
                const active = tipoSolicitud === tipo;
                return (
                  <button
                    key={tipo}
                    onClick={() => setTipoSolicitud(tipo)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "8px 16px",
                      borderRadius: 999,
                      border: active ? "none" : "1px solid var(--border)",
                      background: active ? "var(--red)" : "var(--bg-input)",
                      color: active ? "#fff" : "var(--text-2)",
                      fontSize: 13,
                      fontWeight: 500,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      transition: "all 0.15s",
                    }}
                  >
                    {tipo === "Telefónica" ? (
                      <Phone style={{ width: 14, height: 14 }} />
                    ) : (
                      <User style={{ width: 14, height: 14 }} />
                    )}
                    {tipo}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Tipo de Servicio */}
          <section>
            <p style={sectionLabel}>
              Tipo de Servicio
              <span style={{ color: "var(--red)", fontSize: 13, marginLeft: 4 }}>*</span>
            </p>
            <div style={{ position: "relative" }}>
              <select
                value={tipoEmergenciaId}
                disabled={tipoServicioBloqueado}
                onChange={(e) => {
                  const valor = e.target.value;
                  setTipoEmergenciaId(valor);
                  const match = catalogos.tiposEmergencia.find((t) => String(t.id) === valor);
                  setTipoEmergenciaTexto(match?.nombre ?? "");
                  setErrors((prev) => ({ ...prev, tipoEmergenciaId: false }));
                }}
                style={{
                  ...selectBase,
                  paddingRight: 32,
                  ...errorField(errors.tipoEmergenciaId),
                  ...(tipoServicioBloqueado
                    ? { color: "var(--text-3)", background: "var(--bg-hover)", cursor: "not-allowed", opacity: 0.8 }
                    : {}),
                }}
                className={errorClass(errors.tipoEmergenciaId)}
                aria-invalid={errors.tipoEmergenciaId || undefined}
              >
                <option value="">Seleccionar tipo de emergencia...</option>
                {catalogos.tiposEmergencia.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 14,
                  height: 14,
                  color: "var(--text-3)",
                  pointerEvents: "none",
                }}
              />
            </div>
          </section>

          {/* 4. Tiempos de Atención */}
          <section>
            <p style={sectionLabel}>Tiempos de Atención</p>
            <div style={{ display: "flex", gap: 12 }}>
              {[
                { label: "Salida", value: tiempoSalida, set: setTiempoSalida },
                { label: "Llegada", value: tiempoLlegada, set: setTiempoLlegada },
              ].map((campo) => (
                <div key={campo.label} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500 }}>{campo.label}</span>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <input
                      type="time"
                      value={campo.value}
                      onChange={(e) => campo.set(e.target.value)}
                      style={{ ...inputBase, flex: 1, padding: "8px 10px" }}
                    />
                    <button
                      onClick={() => campo.set(getNow())}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 6,
                        border: "1px solid var(--red)",
                        background: "transparent",
                        color: "var(--red)",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                        fontFamily: "inherit",
                      }}
                    >
                      Ahora
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* 5. Tipos de Asistencia — Dropdown cerrado del catálogo */}
          <section>
            <p style={sectionLabel}>
              Tipos de Asistencia
              <span style={{ color: "var(--red)", fontSize: 13, marginLeft: 4 }}>*</span>
            </p>

            {/* Tags seleccionados */}
            {tiposAsistencia.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                {tiposAsistencia.map((tipo, i) => (
                  <span
                    key={i}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "var(--red)",
                      color: "#fff",
                      fontSize: 12,
                      fontWeight: 500,
                    }}
                  >
                    {tipo}
                    <button
                      onClick={() => setTiposAsistencia(tiposAsistencia.filter((_, j) => j !== i))}
                      style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 0 }}
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div style={{ position: "relative" }}>
              <select
                value=""
                onChange={(e) => {
                  const valor = e.target.value;
                  if (!valor) return;
                  if (!tiposAsistencia.includes(valor)) {
                    setTiposAsistencia([...tiposAsistencia, valor]);
                  }
                  setErrors((prev) => ({ ...prev, tiposAsistencia: false }));
                }}
                style={{ ...selectBase, paddingRight: 32, ...errorField(errors.tiposAsistencia) }}
                className={errorClass(errors.tiposAsistencia)}
                aria-invalid={errors.tiposAsistencia || undefined}
              >
                <option value="">
                  {catalogos.tiposAsistencia.length === 0
                    ? "No hay tipos de asistencia configurados"
                    : "Seleccionar tipo de asistencia..."}
                </option>
                {catalogos.tiposAsistencia
                  .filter((t) => !tiposAsistencia.includes(t.nombre))
                  .map((t) => (
                    <option key={t.id} value={t.nombre}>
                      {t.nombre}
                    </option>
                  ))}
              </select>
              <ChevronDown
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 14,
                  height: 14,
                  color: "var(--text-3)",
                  pointerEvents: "none",
                }}
              />
            </div>
          </section>

          {/* 6. Ubicación */}
          <section>
            <p style={sectionLabel}>
              Ubicación del Incidente
              <span style={{ color: "var(--red)", fontSize: 13, marginLeft: 4 }}>*</span>
            </p>
            <div style={{ position: "relative" }}>
              <MapPin
                style={{
                  position: "absolute",
                  left: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 15,
                  height: 15,
                  color: "var(--text-3)",
                  pointerEvents: "none",
                }}
              />
              <input
                type="text"
                value={ubicacion}
                onChange={(e) => {
                  setUbicacion(e.target.value);
                  setErrors((prev) => ({ ...prev, ubicacion: false }));
                }}
                placeholder="Aldea, sector o punto de referencia"
                style={{
                  ...inputBase,
                  paddingLeft: 32,
                  ...errorField(errors.ubicacion),
                }}
                className={errorClass(errors.ubicacion)}
                aria-invalid={errors.ubicacion || undefined}
              />
            </div>
          </section>

          {/* 7. Hospital de Destino */}
          <section>
            <p style={sectionLabel}>
              Hospital de Destino
              <span style={{ color: "var(--red)", fontSize: 13, marginLeft: 4 }}>*</span>
            </p>
            <div style={{ position: "relative" }}>
              <select
                value={hospitalDestinoId}
                onChange={(e) => {
                  setHospitalDestinoId(e.target.value);
                  setErrors((prev) => ({ ...prev, hospitalDestinoId: false }));
                }}
                style={{ ...selectBase, paddingRight: 32, ...errorField(errors.hospitalDestinoId) }}
                className={errorClass(errors.hospitalDestinoId)}
                aria-invalid={errors.hospitalDestinoId || undefined}
              >
                <option value="">Seleccionar hospital de destino...</option>
                <option value={SIN_TRASLADO}>No fue trasladado</option>
                {catalogos.hospitales.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.nombre}
                  </option>
                ))}
              </select>
              <ChevronDown
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  width: 14,
                  height: 14,
                  color: "var(--text-3)",
                  pointerEvents: "none",
                }}
              />
            </div>
          </section>

          {/* 8. Datos del Paciente */}
          <section>
            <p style={sectionLabel}>Datos del Paciente</p>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Nombre Completo <span style={{ color: "var(--red)" }}>*</span>
                </label>
                <input
                  type="text"
                  value={nombrePaciente}
                  onChange={(e) => {
                    setNombrePaciente(e.target.value);
                    setErrors((prev) => ({ ...prev, nombrePaciente: false }));
                  }}
                  placeholder="Nombre del paciente"
                  style={{
                    ...inputBase,
                    ...errorField(errors.nombrePaciente),
                  }}
                  className={errorClass(errors.nombrePaciente)}
                  aria-invalid={errors.nombrePaciente || undefined}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: "12px" }}>
                <div>
                  <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                    Edad <span style={{ color: "var(--red)" }}>*</span>
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    value={edad}
                    onChange={(e) => {
                      setEdad(e.target.value);
                      setErrors((prev) => ({ ...prev, edad: false }));
                    }}
                    placeholder="—"
                    min={0}
                    max={120}
                    style={{
                      ...inputBase,
                      width: 80,
                      ...errorField(errors.edad),
                    }}
                    className={errorClass(errors.edad)}
                    aria-invalid={errors.edad || undefined}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                    Género <span style={{ color: "var(--red)" }}>*</span>
                  </label>
                  <select
                    value={genero}
                    onChange={(e) => {
                      setGenero(e.target.value);
                      setErrors((prev) => ({ ...prev, genero: false }));
                    }}
                    style={{ ...selectBase, paddingRight: 32, ...errorField(errors.genero) }}
                    className={errorClass(errors.genero)}
                    aria-invalid={errors.genero || undefined}
                  >
                    <option value="" disabled>
                      Seleccione una opción
                    </option>
                    {OpcionesGenero.map((op) => (
                      <option key={op} value={op}>
                        {op}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                  <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                    Solicitante <span style={{ color: "var(--red)" }}>*</span>
                  </label>
                  <input
                    type="text"
                    value={solicitante}
                    onChange={(e) => {
                      setSolicitante(e.target.value);
                      setErrors((prev) => ({ ...prev, solicitante: false }));
                    }}
                    placeholder="Nombre del solicitante"
                    style={{ ...inputBase, ...errorField(errors.solicitante) }}
                    className={errorClass(errors.solicitante)}
                    aria-invalid={errors.solicitante || undefined}
                  />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Acompañante
                </label>
                <input type="text" value={acompanante} onChange={(e) => setAcompanante(e.target.value)} placeholder="Nombre del acompañante" style={inputBase} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Domicilio
                </label>
                <input type="text" value={domicilio} onChange={(e) => setDomicilio(e.target.value)} placeholder="Domicilio del paciente" style={inputBase} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 6 }}>
                  Fallecido
                </label>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    onClick={() => setFallecido(false)}
                    style={{
                      padding: "6px 18px",
                      borderRadius: 999,
                      border: !fallecido ? "none" : "1px solid var(--border)",
                      background: !fallecido ? "var(--success-600)" : "var(--bg-input)",
                      color: !fallecido ? "#fff" : "var(--text-2)",
                      fontSize: 13,
                      fontWeight: !fallecido ? 600 : 400,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      transition: "all 0.15s",
                    }}
                  >
                    No
                  </button>
                  <button
                    onClick={() => setFallecido(true)}
                    style={{
                      padding: "6px 18px",
                      borderRadius: 999,
                      border: fallecido ? "none" : "1px solid var(--border)",
                      background: fallecido ? "var(--red)" : "var(--bg-input)",
                      color: fallecido ? "#fff" : "var(--text-2)",
                      fontSize: 13,
                      fontWeight: fallecido ? 600 : 400,
                      cursor: "pointer",
                      fontFamily: "inherit",
                      transition: "all 0.15s",
                    }}
                  >
                    Sí
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 9. Evaluación / Signos Vitales */}
          <section ref={signosSectionRef}>
            <p style={sectionLabel}>
              <Heart style={{ width: 13, height: 13, color: "var(--red)" }} />
              Evaluación del Paciente / Signos Vitales
            </p>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Presión Arterial (mmHg)
                </label>
                <input type="text" value={presionArterial} onChange={(e) => setPresionArterial(e.target.value)} placeholder="120/80" style={inputBase} ref={presionInputRef} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Frecuencia Cardíaca (BPM)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={frecuenciaCardiaca}
                  onChange={(e) => {
                    setFrecuenciaCardiaca(e.target.value);
                    setErrors((prev) => ({ ...prev, frecuenciaCardiaca: false }));
                  }}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="72"
                  style={{
                    ...inputBase,
                    ...errorField(errors.frecuenciaCardiaca),
                  }}
                  className={errorClass(errors.frecuenciaCardiaca)}
                  aria-invalid={errors.frecuenciaCardiaca || undefined}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Frecuencia Respiratoria (resp/min)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={frecuenciaRespiratoria}
                  onChange={(e) => {
                    setFrecuenciaRespiratoria(e.target.value);
                    setErrors((prev) => ({ ...prev, frecuenciaRespiratoria: false }));
                  }}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="16"
                  style={{ ...inputBase, ...errorField(errors.frecuenciaRespiratoria) }}
                  className={errorClass(errors.frecuenciaRespiratoria)}
                  aria-invalid={errors.frecuenciaRespiratoria || undefined}
                />
              </div>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Saturación de Oxígeno (%SpO₂)
                </label>
                <input
                  type="number"
                  inputMode="numeric"
                  value={saturacion}
                  onChange={(e) => {
                    setSaturacion(e.target.value);
                    setErrors((prev) => ({ ...prev, saturacion: false }));
                  }}
                  onWheel={(e) => e.currentTarget.blur()}
                  placeholder="98"
                  style={{
                    ...inputBase,
                    ...errorField(errors.saturacion),
                  }}
                  className={errorClass(errors.saturacion)}
                  aria-invalid={errors.saturacion || undefined}
                />
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Hora de Toma
                </label>
                <input type="time" value={horaToma} onChange={(e) => setHoraToma(e.target.value)} style={inputBase} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                  Estado al Entregar en Hospital <span style={{ color: "var(--red)" }}>*</span>
                </label>
                <div style={{ position: "relative" }}>
                  <select
                    value={estadoEntrega}
                    onChange={(e) => {
                      setEstadoEntrega(e.target.value);
                      setErrors((prev) => ({ ...prev, estadoEntrega: false }));
                    }}
                    style={{ ...selectBase, paddingRight: 32, ...errorField(errors.estadoEntrega) }}
                    className={errorClass(errors.estadoEntrega)}
                    aria-invalid={errors.estadoEntrega || undefined}
                  >
                    <option value="">Seleccionar estado...</option>
                    {catalogos.estadosEntrega.map((op) => (
                      <option key={op.id} value={op.nombre}>{op.nombre}</option>
                    ))}
                  </select>
                  <ChevronDown
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      width: 14,
                      height: 14,
                      color: "var(--text-3)",
                      pointerEvents: "none",
                    }}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 10. Recursos Asignados */}
          <section>
            <p style={sectionLabel}>
              <Truck style={{ width: 13, height: 13 }} />
              Recursos Asignados
            </p>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                Unidad (es) destacada (s) <span style={{ color: "var(--red)" }}>*</span>
              </label>
              <div style={{ position: "relative" }}>
                <select
                  value={vehiculoId}
                  onChange={(e) => {
                    if (personalBloqueado) return;
                    setVehiculoId(e.target.value);
                    setErrors((prev) => ({ ...prev, vehiculoId: false }));
                  }}
                  disabled={personalBloqueado}
                  style={{
                    ...selectBase,
                    paddingRight: personalBloqueado ? 12 : 32,
                    ...errorField(errors.vehiculoId),
                    ...(personalBloqueado
                      ? {
                          color: "var(--text-3)",
                          background: "var(--bg-hover)",
                          cursor: "not-allowed",
                          opacity: 0.8,
                        }
                      : {}),
                  }}
                  className={errorClass(errors.vehiculoId)}
                  aria-invalid={errors.vehiculoId || undefined}
                >
                  <option value="">Seleccionar unidad...</option>
                  {vehiculosOpciones.map((v) => {
                    const noDisponible =
                      vehiculoAnexo?.vehiculoId === v.vehiculoId &&
                      (v.estado !== "Activo" || v.estadoOperativo !== "Operativa");
                    return (
                      <option key={v.vehiculoId} value={v.vehiculoId}>
                        {nombreVehiculo(v)}{noDisponible ? " (no disponible)" : ""}
                      </option>
                    );
                  })}
                </select>
                {!personalBloqueado && (
                  <ChevronDown
                    style={{
                      position: "absolute",
                      right: 10,
                      top: "50%",
                      transform: "translateY(-50%)",
                      width: 14,
                      height: 14,
                      color: "var(--text-3)",
                      pointerEvents: "none",
                    }}
                  />
                )}
              </div>
            </div>
            {vehiculoSeleccionado && usosHoy >= 2 && (
              <div className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
                <strong>Recomendación de uso de unidades:</strong> La unidad{" "}
                {nombreVehiculo(vehiculoSeleccionado)} ya realizó varios servicios hoy. Se recomienda variar
                las unidades en los próximos turnos para que todas trabajen parejo.
              </div>
            )}
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 4 }}>
                Kilometraje recorrido (km) <span style={{ color: "var(--red)" }}>*</span>
              </label>
              <input
                ref={kmInputRef}
                type="number"
                inputMode="numeric"
                min={0}
                value={kilometrajeRecorrido}
                onChange={(e) => {
                  setKilometrajeRecorrido(e.target.value);
                  setErrors((prev) => ({ ...prev, kilometrajeRecorrido: false }));
                }}
                onWheel={(e) => e.currentTarget.blur()}
                placeholder="0"
                style={{ ...inputBase, width: 160, ...errorField(errors.kilometrajeRecorrido) }}
                className={errorClass(errors.kilometrajeRecorrido)}
                aria-invalid={errors.kilometrajeRecorrido || undefined}
              />
            </div>
            <div>
              <label style={{ fontSize: 12, color: "var(--text-2)", fontWeight: 500, display: "block", marginBottom: 6 }}>
                Personal <span style={{ color: "var(--red)", marginLeft: 4 }}>*</span>
              </label>
              {!personalBloqueado && (
                <div style={{ position: "relative", marginBottom: 8 }}>
                <select
                  value={personalParaAgregar}
                  onChange={(e) => {
                    const id = e.target.value;
                    setPersonalParaAgregar("");
                    if (!id) return;
                    const p = personalLista.find((x) => x.personalId === id);
                    if (p) togglePersonal(p.personalId, p.nombreCompleto);
                  }}
                  disabled={personalDisponibleParaAgregar.length === 0}
                  style={{ ...selectBase, paddingRight: 32, ...errorField(errors.personalAsignado) }}
                  className={errorClass(errors.personalAsignado)}
                  aria-invalid={errors.personalAsignado || undefined}
                >
                  <option value="">
                    {personalDisponibleParaAgregar.length === 0
                      ? "No hay mas personal disponible"
                      : "Agregar personal..."}
                  </option>
                  {personalDisponibleParaAgregar.map((p) => (
                    <option key={p.personalId} value={p.personalId}>{p.nombreCompleto}</option>
                  ))}
                </select>
                <ChevronDown
                  style={{
                    position: "absolute",
                    right: 10,
                    top: "50%",
                    transform: "translateY(-50%)",
                    width: 14,
                    height: 14,
                    color: "var(--text-3)",
                    pointerEvents: "none",
                  }}
                />
                </div>
              )}
              {personalSeleccionado.length === 0 ? (
                <p style={{ color: "var(--text-2)", fontSize: 12, margin: "8px 0" }}>Sin personal asignado</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {personalSeleccionado.map((p) => (
                    <div
                      key={p.personalId ?? p.nombre}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        background: personalBloqueado ? "var(--bg-hover)" : "var(--bg-input)",
                      }}
                    >
                      <span
                        style={{
                          flex: 1,
                          fontSize: 13,
                          fontWeight: personalBloqueado ? 400 : 500,
                          color: personalBloqueado ? "var(--text-3)" : "var(--text-1)",
                        }}
                      >
                        {p.nombre}
                        {personalBloqueado
                          ? ` - ${catalogos.rolesServicio.find((r) => r.id === p.rolServicioId)?.nombre ?? "Sin rol"}`
                          : ""}
                      </span>
                      {!personalBloqueado && (
                        <>
                      <div style={{ position: "relative", width: 170 }}>
                        <select
                          value={p.rolServicioId ?? ""}
                          onChange={(e) => setRolPersonal(p.personalId ?? "", e.target.value ? Number(e.target.value) : null)}
                          style={{ ...selectBase, paddingRight: 28 }}
                        >
                          <option value="">Rol...</option>
                          {catalogos.rolesServicio.map((r) => (
                            <option key={r.id} value={r.id}>{r.nombre}</option>
                          ))}
                        </select>
                        <ChevronDown
                          style={{
                            position: "absolute",
                            right: 8,
                            top: "50%",
                            transform: "translateY(-50%)",
                            width: 13,
                            height: 13,
                            color: "var(--text-3)",
                            pointerEvents: "none",
                          }}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => { if (p.personalId) togglePersonal(p.personalId, p.nombre); }}
                        aria-label="Quitar personal"
                        style={{
                          width: 28,
                          height: 28,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          borderRadius: 6,
                          border: "1px solid var(--border)",
                          background: "transparent",
                          color: "var(--red)",
                          cursor: "pointer",
                          flexShrink: 0,
                        }}
                      >
                        <X size={14} />
                      </button>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {errors.personalAsignado && personalMsg && (
                <p style={{ color: "var(--red)", fontSize: 12, marginTop: 8 }}>{personalMsg}</p>
              )}
            </div>
          </section>

          {/* 11. Insumos Utilizados */}
          <section>
            <p style={sectionLabel}>
              <Package style={{ width: 13, height: 13 }} />
              Insumos Utilizados (opcional)
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {insumos.map((ins, i) => (
                <div key={i} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select
                    value={ins.insumoId}
                    onChange={(e) =>
                      setInsumos(insumos.map((x, j) => (j === i ? { ...x, insumoId: Number(e.target.value) } : x)))
                    }
                    style={{ ...selectBase, flex: 1 }}
                  >
                    <option value={0}>Seleccionar insumo...</option>
                    {itemsDisponibles.map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.nombre} (disponible: {it.cantidadDisponible})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    value={ins.cantidad}
                    onChange={(e) =>
                      setInsumos(insumos.map((x, j) => (j === i ? { ...x, cantidad: Number(e.target.value) } : x)))
                    }
                    onWheel={(e) => e.currentTarget.blur()}
                    style={{ ...inputBase, width: 80 }}
                  />
                  <button
                    type="button"
                    onClick={() => setInsumos(insumos.filter((_, j) => j !== i))}
                    aria-label="Quitar insumo"
                    style={{
                      width: 28,
                      height: 28,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 6,
                      border: "1px solid var(--border)",
                      background: "transparent",
                      color: "var(--red)",
                      cursor: "pointer",
                      flexShrink: 0,
                    }}
                  >
                    <X size={16} />
                  </button>
                </div>
              ))}
              <button
                onClick={() => setInsumos([...insumos, { insumoId: 0, cantidad: 1 }])}
                style={{
                  background: "none",
                  border: "1px dashed var(--border)",
                  borderRadius: 8,
                  padding: "8px",
                  cursor: "pointer",
                  color: "var(--text-2)",
                }}
              >
                + Agregar insumo
              </button>
            </div>
          </section>

          {/* 12. Resumen */}
          <section>
            <p style={sectionLabel}>Resumen del Incidente</p>
            <textarea
              value={resumen}
              onChange={(e) => setResumen(e.target.value)}
              rows={3}
              placeholder="Descripción breve del incidente…"
              style={{ ...inputBase, resize: "vertical", minHeight: 80 }}
              className={errorClass(errors.resumen)}
              aria-invalid={errors.resumen || undefined}
            />
          </section>
        </div>

        {/* Sticky footer */}
        <div
          style={{
            background: "var(--bg-card)",
            borderTop: "1px solid var(--border)",
            padding: "16px 24px",
            display: "flex",
            gap: 12,
            justifyContent: "flex-end",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <Button variant="brand-outline" onClick={handleCancel} disabled={submitting}>
            Cancelar
          </Button>
          <Button variant="brand" onClick={handleSubmit} disabled={submitting || !puedeEditar}>
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={2.5} />
                {isEdit ? "Guardando..." : "Registrando..."}
              </>
            ) : (
              isEdit ? "Guardar Cambios" : "Registrar Emergencia"
            )}
          </Button>
        </div>
      </div>

      <SolicitarEdicionModal
        open={solicitudOpen}
        modulo="emergencias"
        entidadId={serviceId ?? 0}
        onClose={() => setSolicitudOpen(false)}
      />

      <Modal
        open={kmAdvertencia != null}
        onClose={corregirKilometraje}
        size="sm"
        title="Confirmar kilometraje y unidad"
        icon={<AlertTriangle size={22} />}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={corregirKilometraje}>
              Corregir dato
            </Button>
            <Button variant="brand" onClick={confirmarKilometraje}>
              Confirmar y guardar
            </Button>
          </div>
        }
      >
        <p className="text-sm" style={{ color: "var(--text-1)" }}>
          {kmAdvertencia?.mensaje}
        </p>
      </Modal>

      <Modal
        open={signosAdvertenciaOpen}
        onClose={() => setSignosAdvertenciaOpen(false)}
        size="sm"
        title="Signos vitales sin registrar"
        icon={<Heart size={22} />}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={irASignosVitales}>
              Completar signos vitales
            </Button>
            <Button variant="brand" onClick={continuarSinSignos}>
              Continuar y guardar
            </Button>
          </div>
        }
      >
        <p className="text-sm" style={{ color: "var(--text-1)" }}>
          No se registraron signos vitales en esta atención. Se recomienda llenarlos para llevar un mejor
          control del paciente.
        </p>
      </Modal>
    </>
  );
}
