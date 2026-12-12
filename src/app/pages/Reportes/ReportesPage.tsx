import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Search, RotateCcw, Lock } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { useAuth } from "@/context/AuthContext";
import { usePermisos } from "@/hooks/usePermisos";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { PrintSheet } from "@/app/components/print/PrintSheet";
import {
  EstadisticaServiciosSheet,
  type EstadisticaFila,
  type EstadisticaMes,
} from "@/app/components/print/EstadisticaServiciosSheet";
import { type PrintOrientation } from "@/app/components/print/printFormat";
import { PrintFlow } from "@/app/components/print/PrintFlow";
import { buildFirmasOficiales, type FirmaOficial } from "@/app/components/print/firmasOficiales";
import { getPersonal } from "@/services/personalService";
import { getParametros } from "@/services/configuracionService";
import { emergenciaService } from "@/services/emergenciaService";
import type { EmergenciaListItem, TipoEmergencia } from "@/types/emergencia";
import { inventarioService } from "@/services/inventarioService";
import { donacionService } from "@/services/donacionService";
import { vehiculosService } from "@/services/vehiculosService";
import { finanzasService } from "@/services/finanzasService";

type ModuloId = "personal" | "emergencias" | "inventario" | "donaciones" | "vehiculos" | "finanzas";

const MODULOS: { id: ModuloId; label: string }[] = [
  { id: "personal", label: "Personal" },
  { id: "emergencias", label: "Emergencias / Servicios" },
  { id: "inventario", label: "Inventario" },
  { id: "donaciones", label: "Adquisiciones" },
  { id: "vehiculos", label: "Vehículos" },
  { id: "finanzas", label: "Finanzas" },
];

const MESES_ABREV_PDF = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

function abrevMesPdf(mes: EstadisticaMes, abreviar: boolean): string {
  if (!abreviar) return mes.label.toUpperCase();
  const idx = Number(mes.key.slice(5, 7)) - 1;
  return MESES_ABREV_PDF[idx] ?? mes.label.slice(0, 3).toUpperCase();
}

async function imgToDataUrl(src: string): Promise<string> {
  const res = await fetch(src);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

interface Categoria { id: number; nombre: string }

const MESES_LABEL = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

const TIPOS_SERVICIO_OFICIALES = [
  "Maternidad",
  "Accidente de tránsito",
  "Enfermedad común",
  "Traslados a Escuintla",
  "Traslados a Mazatenango",
  "Traslados a Sololá",
  "Traslados a Capital",
  "Suicidios",
  "Traslados locales",
  "Quemaduras",
  "Accidente laboral",
  "AB",
  "Emergencia por lluvias",
  "Conatos / incendios",
  "Asesinatos / o muerte natural",
  "Traslados IGSS Patulul",
  "Traslados a Panajachel",
  "Llamadas falsas",
  "Búsquedas y rescates",
];

function mesKey(iso?: string | null): string {
  const m = (iso ?? "").match(/^(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : "";
}

function buildMeses(desde: string, hasta: string): EstadisticaMes[] {
  const now = new Date();
  const dMatch = desde.match(/^(\d{4})-(\d{2})/);
  const hMatch = hasta.match(/^(\d{4})-(\d{2})/);

  let startY = dMatch ? Number(dMatch[1]) : hMatch ? Number(hMatch[1]) : now.getFullYear();
  let startM = dMatch ? Number(dMatch[2]) - 1 : 0;
  let endY = hMatch ? Number(hMatch[1]) : dMatch ? Number(dMatch[1]) : now.getFullYear();
  let endM = hMatch ? Number(hMatch[2]) - 1 : 11;

  if (startY > endY || (startY === endY && startM > endM)) {
    [startY, startM, endY, endM] = [endY, endM, startY, startM];
  }

  const meses: EstadisticaMes[] = [];
  let y = startY;
  let m = startM;
  for (let guard = 0; guard < 120; guard += 1) {
    meses.push({ key: `${y}-${String(m + 1).padStart(2, "0")}`, label: MESES_LABEL[m] });
    if (y === endY && m === endM) break;
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
  }
  return meses;
}

function fechaCorta(v?: string | null): string {
  if (!v) return "—";
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : v;
}

function moneda(v?: number | null): string {
  return `Q${(Number(v ?? 0)).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function boolEstado(v?: boolean | null): string {
  return v ? "Activo" : "Inactivo";
}

function splitDpiNit(v?: string | null): { dpi: string; nit: string } {
  const val = (v ?? "").trim();
  if (!val) return { dpi: "—", nit: "—" };
  if (/^\d{13}$/.test(val)) return { dpi: val, nit: "—" };
  return { dpi: "—", nit: val };
}

const inputStyle: React.CSSProperties = {
  padding: "7px 10px",
  fontSize: 13,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "var(--bg-input)",
  color: "var(--text-1)",
  fontFamily: "Inter, sans-serif",
};

const labelStyle: React.CSSProperties = {
  fontSize: 11,
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.06em",
  color: "var(--text-3)",
  fontFamily: "Inter, sans-serif",
};

export function ReportesPage() {
  const { user } = useAuth();
  const { reportes: permisosReportes, isAdmin } = usePermisos();
  const [modulo, setModulo] = useState<ModuloId>("personal");
  const [busqueda, setBusqueda] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [estado, setEstado] = useState("");
  const [tipo, setTipo] = useState("");
  const [categoriaId, setCategoriaId] = useState("");
  const [categorias, setCategorias] = useState<Categoria[]>([]);

  const [columnas, setColumnas] = useState<string[]>([]);
  const [filas, setFilas] = useState<string[][]>([]);
  const [totalRegistros, setTotalRegistros] = useState(0);
  const [loading, setLoading] = useState(false);

  const [emergenciasRaw, setEmergenciasRaw] = useState<EmergenciaListItem[]>([]);
  const [tiposServicio, setTiposServicio] = useState<TipoEmergencia[]>([]);
  const [firmas, setFirmas] = useState<FirmaOficial[]>([]);
  const [pdfGenerando, setPdfGenerando] = useState(false);

  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  useEffect(() => {
    let mounted = true;
    getParametros()
      .then((params) => {
        if (mounted) setFirmas(buildFirmasOficiales(params));
      })
      .catch(() => {
        if (mounted) setFirmas(buildFirmasOficiales([]));
      });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (modulo === "inventario") {
      inventarioService.getCategoriasInventario().then(setCategorias).catch(() => setCategorias([]));
    }
  }, [modulo]);

  useEffect(() => {
    let mounted = true;
    emergenciaService
      .getTiposEmergencia()
      .then((r) => { if (mounted) setTiposServicio(r ?? []); })
      .catch(() => { if (mounted) setTiposServicio([]); });
    return () => { mounted = false; };
  }, []);

  const resetFiltros = useCallback(() => {
    setBusqueda("");
    setDesde("");
    setHasta("");
    setEstado("");
    setTipo("");
    setCategoriaId("");
  }, []);

  const cargar = useCallback(async () => {
    setLoading(true);
    setEmergenciasRaw([]);
    try {
      let cols: string[] = [];
      let rows: string[][] = [];

      if (modulo === "personal") {
        const res = await getPersonal({ pagina: 1, tamanio: 1000, busqueda: busqueda || undefined, estado: estado === "" ? undefined : estado === "Activo" });
        const items = res.items as unknown as Array<{
          codigoBombero?: string | null; nombreCompleto?: string; dpi?: string;
          rangoNombre?: string | null; telefono?: string; estado?: boolean; username?: string | null; rolNombre?: string | null; fechaIngreso?: string;
        }>;
        cols = ["Código", "Nombre completo", "DPI", "Rango", "Teléfono", "Estado", "Usuario", "Rol", "Ingreso"];
        rows = items.map((p) => [
          p.codigoBombero ?? "—",
          p.nombreCompleto ?? "—",
          p.dpi ?? "—",
          p.rangoNombre ?? "—",
          p.telefono ?? "—",
          boolEstado(p.estado),
          p.username ?? "—",
          p.rolNombre ?? "—",
          fechaCorta(p.fechaIngreso),
        ]);
      } else if (modulo === "emergencias") {
        const res = await emergenciaService.getEmergencias({
          pagina: 1, tamanoPagina: 1000,
          busqueda: busqueda || undefined,
          desde: desde || undefined, hasta: hasta || undefined,
        });
        setEmergenciasRaw(res.items ?? []);
        cols = ["No. incidente", "Fecha", "Paciente", "Edad", "Género", "Ubicación", "Hospital", "Unidad", "Personal asignado", "Registrado por"];
        rows = res.items.map((e) => [
          e.numeroIncidente, fechaCorta(e.fecha), e.paciente,
          e.edad != null ? String(e.edad) : "—", e.genero ?? "—",
          e.ubicacion ?? "—", e.hospitalDestinoNombre ?? "—", e.unidadAsignadaNombre ?? "—",
          e.personalAsignadoResumen?.trim() || "—",
          e.creadoPorNombre?.trim() || "—",
        ]);
      } else if (modulo === "inventario") {
        const res = await inventarioService.getItems({
          pagina: 1, tamanio: 1000,
          busqueda: busqueda || undefined,
          categoriaInvId: categoriaId ? Number(categoriaId) : undefined,
        });
        cols = ["Código", "Nombre", "Categoría", "Stock", "Stock mín.", "Unidad", "Valor unit.", "Origen", "Estado", "Creado"];
        rows = res.items.map((i) => [
          i.codigoBarras ?? "—", i.nombre, i.categoriaNombre ?? "—",
          String(i.stockActual), String(i.stockMinimo), i.unidadMedida ?? "—",
          i.valorUnitario != null ? moneda(i.valorUnitario) : "—",
          i.origen ?? "—", i.estado ?? "—", fechaCorta(i.createdAt),
        ]);
      } else if (modulo === "donaciones") {
        const res = await donacionService.getDonaciones({
          pagina: 1, tamanio: 1000,
          busqueda: busqueda || undefined, tipo: tipo || undefined, estado: estado || undefined,
        });
        cols = ["No. recibo", "Fecha", "Donante", "DPI", "NIT", "Tipo", "Categoría", "Monto", "Estado", "Creado"];
        rows = res.items.map((d) => {
          const { dpi, nit } = splitDpiNit(d.dpiNit);
          return [
            d.noRecibo ?? "—", fechaCorta(d.fecha), d.donante, dpi, nit,
            d.tipo, d.categoria ?? "—", moneda(d.monto), d.estado, fechaCorta(d.createdAt),
          ];
        });
      } else if (modulo === "vehiculos") {
        const res = await vehiculosService.getVehiculos({
          pagina: 1, tamanio: 500,
          busqueda: busqueda || undefined, estado: estado || undefined, estadoOperativo: tipo || undefined,
        });
        cols = ["Código", "Tipo", "Marca / Modelo", "Placa", "Año", "Origen", "Estado operativo", "Estado", "Creado"];
        rows = res.items.map((v) => [
          v.codigo ?? v.noUnidad ?? "—",
          v.tipoNombre ?? "—",
          `${v.marca} ${v.modelo}`,
          v.placa ?? "—",
          v.anio != null ? String(v.anio) : "—",
          v.origen,
          v.estadoOperativo,
          v.estado,
          fechaCorta(v.createdAt),
        ]);
      } else if (modulo === "finanzas") {
        const res = await finanzasService.getTransacciones({
          pagina: 1, tamanio: 1000,
          tipo: (tipo as "INGRESO" | "GASTO" | "DONACION" | undefined) || undefined,
          fechaDesde: desde || undefined, fechaHasta: hasta || undefined,
          busqueda: busqueda || undefined,
        });
        cols = ["Fecha", "Tipo", "Descripción", "Referencia", "Monto", "Responsable", "Origen", "Creado"];
        rows = res.items.map((t) => [
          fechaCorta(t.fecha), t.tipo, t.descripcion, t.referencia ?? "—", moneda(t.monto), t.responsableNombre ?? "—", t.moduloOrigen ?? "—", fechaCorta(t.createdAt),
        ]);
      }

      setColumnas(cols);
      setFilas(rows);
      setTotalRegistros(rows.length);
    } catch (err) {
      console.error("Error cargando reporte:", err);
      setColumnas([]);
      setFilas([]);
      setTotalRegistros(0);
    } finally {
      setLoading(false);
    }
  }, [modulo, busqueda, desde, hasta, estado, tipo, categoriaId]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const filtrosResumen = (() => {
    const partes: string[] = [];
    if (desde && hasta) partes.push(`${fechaCorta(desde)} al ${fechaCorta(hasta)}`);
    else if (desde) partes.push(`Desde ${fechaCorta(desde)}`);
    else if (hasta) partes.push(`Hasta ${fechaCorta(hasta)}`);
    if (estado) partes.push(`Estado: ${estado}`);
    if (tipo) partes.push(`Tipo: ${tipo}`);
    if (categoriaId) partes.push(`Categoría: ${categorias.find((c) => String(c.id) === categoriaId)?.nombre ?? categoriaId}`);
    if (busqueda) partes.push(`Búsqueda: "${busqueda}"`);
    return partes.length ? partes.join(" · ") : "Todos los registros";
  })();

  const meses = useMemo(() => buildMeses(desde, hasta), [desde, hasta]);

  const anio = useMemo(() => {
    const y0 = meses[0]?.key.slice(0, 4) ?? String(new Date().getFullYear());
    const y1 = meses[meses.length - 1]?.key.slice(0, 4) ?? y0;
    return y0 === y1 ? y0 : `${y0}–${y1}`;
  }, [meses]);

  const tiposOrdenados = useMemo(() => {
    const base: TipoEmergencia[] = tiposServicio.length
      ? tiposServicio
      : TIPOS_SERVICIO_OFICIALES.map((nombre, i) => ({ id: -(i + 1), nombre }));
    return [...base].sort((a, b) => {
      const ia = TIPOS_SERVICIO_OFICIALES.indexOf(a.nombre);
      const ib = TIPOS_SERVICIO_OFICIALES.indexOf(b.nombre);
      if (ia === -1 && ib === -1) return a.nombre.localeCompare(b.nombre, "es");
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    });
  }, [tiposServicio]);

  const estadistica = useMemo(() => {
    const claves = new Set(meses.map((m) => m.key));
    const index = new Map<number, Map<string, number>>();
    for (const e of emergenciasRaw) {
      if (e.tipoEmergenciaId == null) continue;
      const key = mesKey(e.fecha);
      if (!claves.has(key)) continue;
      let porMes = index.get(e.tipoEmergenciaId);
      if (!porMes) {
        porMes = new Map<string, number>();
        index.set(e.tipoEmergenciaId, porMes);
      }
      porMes.set(key, (porMes.get(key) ?? 0) + 1);
    }
    const filasStats: EstadisticaFila[] = tiposOrdenados.map((t, i) => ({
      numero: i + 1,
      tipo: t.nombre,
      conteos: meses.map((m) => index.get(t.id)?.get(m.key) ?? 0),
    }));
    const totales = meses.map((_, mi) => filasStats.reduce((s, r) => s + r.conteos[mi], 0));
    return { filasStats, totales };
  }, [emergenciasRaw, tiposOrdenados, meses]);

  const renderHoja = (orientation: PrintOrientation) => {
    if (modulo === "emergencias") {
      return (
        <EstadisticaServiciosSheet
          anio={anio}
          meses={meses}
          filas={estadistica.filasStats}
          totales={estadistica.totales}
          firmas={firmas}
          size="letter"
          orientation={orientation}
        />
      );
    }
    return (
      <PrintSheet
        titulo={`Reporte de ${MODULOS.find((m) => m.id === modulo)?.label ?? ""}`}
        filtros={filtrosResumen}
        impresoPor={impresoPor}
        columnas={columnas}
        filas={filas}
        totalRegistros={totalRegistros}
        size="letter"
        orientation={orientation}
        showTotalRegistros={false}
        footerText="Subestación 33, San Lucas Tolimán - Sololá"
      />
    );
  };

  const descargarPdf = async () => {
    if (modulo !== "emergencias") return;
    setPdfGenerando(true);
    try {
      const { jsPDF } = await import("jspdf");
      const [logoIzq, logoDer] = await Promise.all([
        imgToDataUrl(logoIzquierdo),
        imgToDataUrl(logoDerecho),
      ]);

      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
      const pageW = doc.internal.pageSize.getWidth();
      const margin = 12;
      const abreviar = meses.length > 4;

      // ── Encabezado ──
      doc.addImage(logoIzq, "PNG", margin, margin - 4, 18, 18);
      doc.addImage(logoDer, "PNG", pageW - margin - 18, margin - 4, 18, 18);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13);
      doc.text(`Estadística de servicios atendidos año ${anio},`, pageW / 2, margin + 2, { align: "center" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9);
      doc.text("Sub Estación 33 Bomberos Voluntarios San Lucas Tolimán.", pageW / 2, margin + 7, { align: "center" });

      // ── Tabla ──
      const n = meses.length || 1;
      const colNo = 10;
      const colTipo = 60;
      const colMes = (pageW - 2 * margin - colNo - colTipo) / n;
      const rowH = 6.4;
      const tableTop = margin + 14;
      const xNo = margin;
      const xTipo = margin + colNo;
      const xMes = margin + colNo + colTipo;

      doc.setFillColor(217, 217, 217);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.rect(xNo, tableTop, colNo, rowH, "FD");
      doc.text("No.", xNo + colNo / 2, tableTop + rowH - 2, { align: "center" });
      doc.rect(xTipo, tableTop, colTipo, rowH, "FD");
      doc.text("TIPO DE SERVICIOS", xTipo + 2, tableTop + rowH - 2);
      meses.forEach((m, i) => {
        const mx = xMes + i * colMes;
        doc.rect(mx, tableTop, colMes, rowH, "FD");
        doc.text(abrevMesPdf(m, abreviar), mx + colMes / 2, tableTop + rowH - 2, { align: "center" });
      });

      let y = tableTop + rowH;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      estadistica.filasStats.forEach((fila) => {
        doc.rect(xNo, y, colNo, rowH);
        doc.text(String(fila.numero), xNo + colNo / 2, y + rowH - 1.8, { align: "center" });
        doc.rect(xTipo, y, colTipo, rowH);
        doc.text(fila.tipo, xTipo + 2, y + rowH - 1.8);
        fila.conteos.forEach((v, i) => {
          const mx = xMes + i * colMes;
          doc.rect(mx, y, colMes, rowH);
          doc.text(String(v), mx + colMes / 2, y + rowH - 1.8, { align: "center" });
        });
        y += rowH;
      });

      doc.setFont("helvetica", "bold");
      doc.setTextColor(185, 28, 28);
      doc.rect(xNo, y, colNo + colTipo, rowH);
      doc.text("TOTAL DE SERVICIOS", xTipo + 2, y + rowH - 1.8);
      estadistica.totales.forEach((v, i) => {
        const mx = xMes + i * colMes;
        doc.rect(mx, y, colMes, rowH);
        doc.text(String(v), mx + colMes / 2, y + rowH - 1.8, { align: "center" });
      });
      doc.setTextColor(0, 0, 0);

      // ── Firmas oficiales (3 arriba + 1 abajo) ──
      const sigY = y + rowH + 10;
      const colFirma = (pageW - 2 * margin) / 3;
      firmas.slice(0, 3).forEach((f, i) => {
        const sx = margin + i * colFirma;
        const cx = sx + colFirma / 2;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text("F)", sx, sigY);
        doc.line(sx + 6, sigY, sx + colFirma - 4, sigY);
        doc.text(f.nombre, cx, sigY + 5, { align: "center" });
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.text(f.cargo.toUpperCase(), cx, sigY + 9, { align: "center" });
      });
      const tesorero = firmas[3];
      if (tesorero) {
        const sx = margin + colFirma;
        const cx = sx + colFirma / 2;
        const by = sigY + 20;
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.text("F)", sx, by);
        doc.line(sx + 6, by, sx + colFirma - 4, by);
        doc.text(tesorero.nombre, cx, by + 5, { align: "center" });
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.text(tesorero.cargo.toUpperCase(), cx, by + 9, { align: "center" });
      }

      const nombreArchivo = `Estadistica_Servicios_33Cia_${anio.replace(/[^0-9A-Za-z-]/g, "_")}.pdf`;
      doc.save(nombreArchivo);
    } catch (err) {
      console.error("Error generando PDF:", err);
    } finally {
      setPdfGenerando(false);
    }
  };

  if (!isAdmin && !permisosReportes.ver) {
    return (
      <div style={{ minHeight: "100vh", background: "var(--bg-page)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <div style={{ background: "var(--bg-card)", borderRadius: 24, padding: "48px 40px", textAlign: "center", maxWidth: 400, width: "100%", boxShadow: "var(--shadow)", border: "1px solid var(--border)" }}>
          <div style={{ width: 72, height: 72, borderRadius: "50%", background: "var(--brand-100)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 20px" }}>
            <Lock size={34} color="var(--red)" />
          </div>
          <h2 style={{ fontFamily: "Manrope, sans-serif", fontWeight: 800, fontSize: 22, color: "var(--text-1)", margin: "0 0 10px" }}>
            Acceso Restringido
          </h2>
          <p style={{ fontFamily: "Inter, sans-serif", fontSize: 14, color: "var(--text-2)", lineHeight: 1.6, margin: 0 }}>
            No tienes permiso para ver el módulo de Reportes.
          </p>
        </div>
      </div>
    );
  }

  const puedeImprimir = isAdmin || permisosReportes.imprimir;

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto px-4 py-6 sm:px-8 lg:px-10 animate-page-enter">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-['Manrope:ExtraBold',sans-serif] text-[26px] sm:text-[32px] font-extrabold leading-tight tracking-[-1px]" style={{ color: "var(--text-1)" }}>
            REPORTES
          </h1>
          <p className="mt-1 text-[15px]" style={{ color: "var(--text-2)" }}>
            Resumen de registros por módulo, con impresión tipo Excel.
          </p>
        </div>
      </div>

      {/* ── Filtros ── */}
      <div className="rounded-2xl p-4" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label style={labelStyle}>Módulo</label>
            <select value={modulo} onChange={(e) => { setModulo(e.target.value as ModuloId); resetFiltros(); }} style={inputStyle}>
              {MODULOS.map((m) => (
                <option key={m.id} value={m.id}>{m.label}</option>
              ))}
            </select>
          </div>

          {(modulo === "emergencias" || modulo === "finanzas") && (
            <>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Desde</label>
                <DateFilterInput className="w-full" value={desde} onChange={setDesde} title="Desde" style={inputStyle} />
              </div>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Hasta</label>
                <DateFilterInput className="w-full" value={hasta} onChange={setHasta} title="Hasta" align="right" style={inputStyle} />
              </div>
            </>
          )}

          {modulo === "personal" && (
            <div className="flex flex-col gap-1">
              <label style={labelStyle}>Estado</label>
              <select value={estado} onChange={(e) => setEstado(e.target.value)} style={inputStyle}>
                <option value="">Todos</option>
                <option value="Activo">Activo</option>
                <option value="Inactivo">Inactivo</option>
              </select>
            </div>
          )}

          {modulo === "inventario" && (
            <div className="flex flex-col gap-1">
              <label style={labelStyle}>Categoría</label>
              <select value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} style={inputStyle}>
                <option value="">Todas</option>
                {categorias.map((c) => (
                  <option key={c.id} value={String(c.id)}>{c.nombre}</option>
                ))}
              </select>
            </div>
          )}

          {modulo === "donaciones" && (
            <>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Tipo</label>
                <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inputStyle}>
                  <option value="">Todos</option>
                  <option value="Monetaria">Monetaria</option>
                  <option value="Material">Material</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Estado</label>
                <select value={estado} onChange={(e) => setEstado(e.target.value)} style={inputStyle}>
                  <option value="">Todos</option>
                  <option value="Pendiente">Pendiente</option>
                  <option value="Confirmado">Confirmado</option>
                  <option value="Procesado">Procesado</option>
                </select>
              </div>
            </>
          )}

          {modulo === "vehiculos" && (
            <>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Estado</label>
                <select value={estado} onChange={(e) => setEstado(e.target.value)} style={inputStyle}>
                  <option value="">Todos</option>
                  <option value="Activo">Activo</option>
                  <option value="Inactivo">Inactivo</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label style={labelStyle}>Estado operativo</label>
                <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inputStyle}>
                  <option value="">Todos</option>
                  <option value="Operativa">Operativa</option>
                  <option value="En Servicio">En Servicio</option>
                  <option value="Mantenimiento">Mantenimiento</option>
                  <option value="Fuera de Servicio">Fuera de Servicio</option>
                </select>
              </div>
            </>
          )}

          {modulo === "finanzas" && (
            <div className="flex flex-col gap-1">
              <label style={labelStyle}>Tipo</label>
              <select value={tipo} onChange={(e) => setTipo(e.target.value)} style={inputStyle}>
                <option value="">Todos</option>
                <option value="INGRESO">Ingreso</option>
                <option value="GASTO">Gasto</option>
                <option value="DONACION">Adquisición</option>
              </select>
            </div>
          )}

          <div className="flex flex-col gap-1" style={{ minWidth: 200 }}>
            <label style={labelStyle}>Buscar</label>
            <div style={{ position: "relative" }}>
              <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--neutral-400)" }} />
              <input
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar..."
                style={{ ...inputStyle, paddingLeft: 30, width: "100%" }}
              />
            </div>
          </div>

          <div className="flex gap-2 ml-auto pb-0.5">
            <Button variant="outline" size="sm" onClick={resetFiltros}>
              <RotateCcw size={14} /> Limpiar
            </Button>
            {modulo === "emergencias" && puedeImprimir && (
              <Button
                variant="brand-outline"
                size="sm"
                onClick={descargarPdf}
                disabled={pdfGenerando || loading}
              >
                <Download size={15} /> {pdfGenerando ? "Generando..." : "Descargar PDF"}
              </Button>
            )}
            {puedeImprimir && (
              <PrintFlow
                key={modulo}
                orientation="landscape"
                renderSheet={renderHoja}
                buttonVariant="brand"
                label="Imprimir"
                disabled={loading || (modulo !== "emergencias" && filas.length === 0)}
              />
            )}
          </div>
        </div>
      </div>

      {/* ── Vista previa ── */}
      <div className="rounded-2xl overflow-hidden" style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}>
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: "var(--divider)" }}>
          <p className="font-bold text-[14px]" style={{ color: "var(--text-1)", fontFamily: "Manrope, sans-serif" }}>
            {MODULOS.find((m) => m.id === modulo)?.label} — {totalRegistros} registro{totalRegistros !== 1 ? "s" : ""}
          </p>
          {loading && <span className="text-[12px]" style={{ color: "var(--text-3)" }}>Cargando...</span>}
        </div>
        <div className="overflow-auto" style={{ maxHeight: "60vh" }}>
          <table className="w-full" style={{ borderCollapse: "collapse", fontFamily: "Inter, sans-serif", fontSize: 12 }}>
            <thead>
              <tr>
                {columnas.map((c) => (
                  <th key={c} className="sticky top-0 z-10 px-3 py-2.5 text-left text-[11px] uppercase tracking-wide" style={{ background: "var(--bg-hover)", color: "var(--text-2)", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" }}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((fila, i) => (
                <tr key={i} style={{ borderBottom: "1px solid var(--divider)" }}>
                  {fila.map((val, j) => (
                    <td key={j} className="px-3 py-2" style={{ color: "var(--text-1)", whiteSpace: "nowrap" }}>{val}</td>
                  ))}
                </tr>
              ))}
              {filas.length === 0 && !loading && (
                <tr>
                  <td colSpan={columnas.length || 1} className="px-4 py-10 text-center text-[13px]" style={{ color: "var(--text-3)" }}>
                    No hay registros para los filtros seleccionados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
