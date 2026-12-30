import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Printer, Search, RotateCcw, Lock } from "lucide-react";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { Button } from "@/app/components/ui/button";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { useAuth } from "@/context/AuthContext";
import { usePermisos } from "@/hooks/usePermisos";
import {
  EstadisticaServiciosSheet,
  type EstadisticaFila,
  type EstadisticaMes,
} from "@/app/components/print/EstadisticaServiciosSheet";
import { type PrintOrientation } from "@/app/components/print/printFormat";
import { PrintFlow } from "@/app/components/print/PrintFlow";
import { PrintSheet } from "@/app/components/print/PrintSheet";
import { imprimirPdf } from "@/app/components/print/inventarioCentralPdf";
import { generarPdfReporteGeneral } from "@/app/components/print/reporteGeneralPdf";
import { buildFirmasOficiales, type FirmaOficial } from "@/app/components/print/firmasOficiales";
import { getPersonal } from "@/services/personalService";
import { getParametros, type ParametroSistema } from "@/services/configuracionService";
import { emergenciaService } from "@/services/emergenciaService";
import type { EmergenciaListItem, TipoEmergencia } from "@/types/emergencia";
import type { Donacion } from "@/types/donacion";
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

interface Categoria { id: number; nombre: string }

interface ImagenPdf {
  dataUrl: string;
  width: number;
  height: number;
}

const MESES_ABREV = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

async function cargarImagenPdf(src: string): Promise<ImagenPdf | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (!width || !height) {
          resolve(null);
          return;
        }
        const escala = Math.min(1, 600 / Math.max(width, height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(width * escala));
        canvas.height = Math.max(1, Math.round(height * escala));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ dataUrl: canvas.toDataURL("image/png"), width, height });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function etiquetaMesPdf(mes: EstadisticaMes, index: number, abreviar: boolean): string {
  return abreviar ? MESES_ABREV[index] ?? mes.label.toUpperCase() : mes.label.toUpperCase();
}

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

function origenDonacion(d: Donacion): "Central" | "Civil" {
  return d.origenRecepcion === "Civil" ? "Civil" : "Central";
}

function codigoDonacion(d: Donacion): string {
  const codigos = d.materiales
    ?.map((m) => m.codigoBarras?.trim())
    .filter((codigo): codigo is string => Boolean(codigo)) ?? [];
  if (codigos.length > 0) return codigos.join(", ");
  if (origenDonacion(d) === "Central") return d.noRecibo?.trim() ?? "";
  return "";
}

function referenciaDonacion(d: Donacion): string {
  if (origenDonacion(d) === "Civil") return d.noRecibo?.trim() || "Sin código";
  return codigoDonacion(d) || "Sin código";
}

function activoDonacion(d: Donacion): string {
  const materiales = d.materiales?.map((m) => m.descripcion).join(", ") ?? "";
  return materiales || d.descripcion || "—";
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
  const [firmasParams, setFirmasParams] = useState<ParametroSistema[]>([]);
  const [pdfGenerando, setPdfGenerando] = useState(false);
  const [pdfTablaGenerando, setPdfTablaGenerando] = useState(false);

  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  useEffect(() => {
    let mounted = true;
    getParametros()
      .then((params) => {
        if (mounted) setFirmasParams(params);
      })
      .catch(() => {
        if (mounted) setFirmasParams([]);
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
        cols = ["Fecha", "Referencia", "Donante", "Activo", "Origen", "Valor"];
        rows = res.items.map((d) => [
          fechaCorta(d.fecha),
          referenciaDonacion(d),
          d.donante || "—",
          activoDonacion(d),
          origenDonacion(d),
          moneda(d.monto),
        ]);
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

  const firmas = useMemo<FirmaOficial[]>(
    () => buildFirmasOficiales(firmasParams, anio),
    [firmasParams, anio]
  );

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
      />
    );
  };

  const imprimirReporteTabla = async () => {
    if (modulo === "emergencias" || modulo === "finanzas" || pdfTablaGenerando) return;
    setPdfTablaGenerando(true);
    try {
      const titulo = `Reporte de ${MODULOS.find((m) => m.id === modulo)?.label ?? ""}`;
      const blob = await generarPdfReporteGeneral({ titulo, columnas, filas, firmas });
      await imprimirPdf(blob, titulo);
    } catch (error) {
      console.error("Error generando PDF del reporte:", error);
    } finally {
      setPdfTablaGenerando(false);
    }
  };

  const descargarPdf = async () => {
    if (modulo !== "emergencias") return;
    setPdfGenerando(true);
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "letter" });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();
      const margenX = 12;
      const contentW = pageW - margenX * 2;
      const nombreArchivo = `Estadistica_Servicios_Sub_33Cia_${anio.replace(/[^0-9A-Za-z-]/g, "_")}.pdf`;

      const [logoIzq, logoDer] = await Promise.all([
        cargarImagenPdf(logoIzquierdo),
        cargarImagenPdf(logoDerecho),
      ]);

      const logoSize = 15;
      const agregarLogo = (imagen: ImagenPdf | null, x: number) => {
        if (!imagen) return;
        const escala = Math.min(logoSize / imagen.width, logoSize / imagen.height);
        const w = imagen.width * escala;
        const h = imagen.height * escala;
        doc.addImage(imagen.dataUrl, "PNG", x + (logoSize - w) / 2, 10 + (logoSize - h) / 2, w, h);
      };
      agregarLogo(logoIzq, margenX);
      agregarLogo(logoDer, pageW - margenX - logoSize);

      doc.setFont("helvetica", "bold");
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(11);
      doc.text(`ESTADÍSTICA DE SERVICIOS ATENDIDOS AÑO ${anio},`, pageW / 2, 16, { align: "center" });
      doc.setFontSize(9);
      doc.text("Sub Estación 33 Bomberos Voluntarios San Lucas Tolimán.", pageW / 2, 21.5, { align: "center" });

      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.5);
      doc.line(margenX, 30, pageW - margenX, 30);

      const abreviarMeses = meses.length > 4;
      const etiquetasMeses = meses.map((mes, i) => etiquetaMesPdf(mes, i, abreviarMeses));
      const filas = estadistica.filasStats;
      const colNo = 10;
      const colMes = abreviarMeses ? 12 : 24;
      const colTipo = contentW - colNo - colMes * meses.length;
      const tableTop = 34;
      const rowH = Math.min(6, (pageH - tableTop - 58) / Math.max(1, filas.length + 2));

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(17, 24, 39);
      doc.setFillColor(229, 231, 235);
      doc.setDrawColor(17, 24, 39);
      doc.setLineWidth(0.2);
      let y = tableTop;
      let x = margenX;
      const columnas = [
        { ancho: colNo, texto: "NO." },
        { ancho: colTipo, texto: "TIPO DE SERVICIOS" },
        ...etiquetasMeses.map((texto) => ({ ancho: colMes, texto })),
      ];
      for (const columna of columnas) {
        doc.setFillColor(229, 231, 235);
        doc.setDrawColor(17, 24, 39);
        doc.rect(x, y, columna.ancho, rowH, "FD");
        doc.setTextColor(17, 24, 39);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7.5);
        doc.text(columna.texto, x + columna.ancho / 2, y + rowH / 2, { align: "center", baseline: "middle" });
        x += columna.ancho;
      }

      y += rowH;
      doc.setFont("helvetica", "normal");
      doc.setTextColor(0, 0, 0);
      for (const fila of filas) {
        x = margenX;
        const celdas = [String(fila.numero), fila.tipo, ...fila.conteos.map(String)];
        const anchos = [colNo, colTipo, ...meses.map(() => colMes)];
        for (let i = 0; i < celdas.length; i += 1) {
          const ancho = anchos[i] ?? colMes;
          doc.rect(x, y, ancho, rowH, "S");
          doc.setFontSize(7.5);
          if (i === 1) {
            let fontSize = 7.5;
            while (fontSize > 5.8 && doc.getTextWidth(celdas[i]) > ancho - 4) {
              fontSize -= 0.2;
              doc.setFontSize(fontSize);
            }
            doc.text(celdas[i], x + 2, y + rowH / 2, { baseline: "middle" });
          } else {
            doc.text(celdas[i], x + ancho / 2, y + rowH / 2, { align: "center", baseline: "middle" });
          }
          x += ancho;
        }
        y += rowH;
      }

      x = margenX;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(185, 28, 28);
      doc.rect(x, y, colNo + colTipo, rowH, "S");
      doc.text("TOTAL DE SERVICIOS", x + 2, y + rowH / 2, { baseline: "middle" });
      x += colNo + colTipo;
      for (let mi = 0; mi < meses.length; mi += 1) {
        doc.rect(x, y, colMes, rowH, "S");
        doc.text(String(estadistica.totales[mi] ?? 0), x + colMes / 2, y + rowH / 2, {
          align: "center",
          baseline: "middle",
        });
        x += colMes;
      }
      y += rowH;

      doc.setTextColor(0, 0, 0);
      const anchoFirma = contentW / 3;
      const dibujarFirma = (firma: FirmaOficial, centroX: number, top: number) => {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.text("F) _______________________", centroX, top, { align: "center" });
        doc.setFont("helvetica", "bold");
        doc.text(firma.nombre, centroX, top + 4, { align: "center" });
        doc.setFont("helvetica", "normal");
        doc.setFontSize(6.5);
        doc.text(firma.cargo, centroX, top + 8, { align: "center" });
      };

      const firmaTop = y + 16;
      firmas.slice(0, 3).forEach((firma, i) => {
        dibujarFirma(firma, margenX + anchoFirma * (i + 0.5), firmaTop);
      });
      if (firmas[3]) dibujarFirma(firmas[3], pageW / 2, firmaTop + 18);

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
            {puedeImprimir && (modulo === "emergencias" || modulo === "finanzas") && (
              <PrintFlow
                key={modulo}
                orientation="landscape"
                renderSheet={renderHoja}
                buttonVariant="brand"
                label="Imprimir"
                disabled={loading || (modulo === "finanzas" && filas.length === 0)}
              />
            )}
            {puedeImprimir && modulo !== "emergencias" && modulo !== "finanzas" && (
              <Button
                variant="brand"
                onClick={() => void imprimirReporteTabla()}
                disabled={loading || filas.length === 0 || pdfTablaGenerando}
              >
                <Printer className="size-4" /> {pdfTablaGenerando ? "Generando..." : "Imprimir"}
              </Button>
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
