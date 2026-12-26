import type { Cell, PaperSize, Workbook, Worksheet } from "exceljs";
import type { ReporteCupones } from "@/types/vehiculos";
import type { FirmaOficial } from "@/app/components/print/firmasOficiales";

/* ============================================================================
   Exportación a Excel del reporte oficial de cupones (Vehículos › Cupones).
   Replica el diseño de la hoja impresa (ReporteCuponesPrintSheet): mismas 15
   columnas, encabezados combinados, colores, bordes, totales y bloque de firmas.
   Los montos y números se guardan como NÚMEROS reales (se pueden sumar/filtrar).
   ============================================================================ */

/** Tamaño de papel de Excel: 1 = Carta, 9 = A4, 5 = Oficio (Legal). */
const PAPEL_EXCEL = 1;

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

/** Mismas proporciones (%) que COLUMNAS de la hoja impresa, convertidas a ancho de columna de Excel. */
const PORCENTAJES = [5.92, 10.6, 4.9, 7.4, 4.69, 6.33, 6.6, 6.9, 10.9, 5.51, 5.51, 5.2, 5.92, 6.62, 7.0];
const FACTOR_ANCHO = 1.7;
const ANCHOS = PORCENTAJES.map((p) => Math.round(p * FACTOR_ANCHO * 10) / 10);
const TOTAL_COLS = ANCHOS.length; // 15

const FUENTE = "Arial";
const FORMATO_Q = '"Q "#,##0.00';
const COLOR = {
  borde: "FF333333",
  header: "FFBFBFBF",
  subheader: "FFD9D9D9",
  blanco: "FFFFFFFF",
  texto: "FF000000",
};

/** Posición (columnas inicio-fin, 1-based) de las firmas: izquierda, centro y derecha. */
const GRUPOS_FIRMA: [number, number][] = [[2, 5], [7, 10], [12, 15]];

type Alin = "left" | "center" | "right";
interface Estilo {
  bold?: boolean;
  size?: number;
  fill?: string;
  h?: Alin;
  v?: "top" | "middle" | "bottom";
  wrap?: boolean;
  fmt?: string;
  indent?: number;
  borde?: "todos" | "inferior" | "ninguno";
}

const lineaFina = { style: "thin" as const, color: { argb: COLOR.borde } };

function aplicar(cell: Cell, e: Estilo = {}) {
  cell.font = { name: FUENTE, size: e.size ?? 10, bold: !!e.bold, color: { argb: COLOR.texto } };
  cell.alignment = {
    horizontal: e.h ?? "center",
    vertical: e.v ?? "middle",
    wrapText: e.wrap ?? true,
    indent: e.indent,
  };
  if (e.fill) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: e.fill } };
  if (e.fmt) cell.numFmt = e.fmt;
  const borde = e.borde ?? "todos";
  if (borde === "todos") {
    cell.border = { top: lineaFina, left: lineaFina, bottom: lineaFina, right: lineaFina };
  } else if (borde === "inferior") {
    cell.border = { bottom: { style: "thin", color: { argb: "FF000000" } } };
  }
}

/** Combina un rango (si abarca más de una celda), aplica estilo a TODAS sus celdas y escribe el valor. */
function rango(
  ws: Worksheet, r1: number, c1: number, r2: number, c2: number,
  valor: string | number | null, e: Estilo = {},
) {
  if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) aplicar(ws.getCell(r, c), e);
  ws.getCell(r1, c1).value = valor;
}

const celda = (ws: Worksheet, r: number, c: number, valor: string | number | null, e: Estilo = {}) =>
  rango(ws, r, c, r, c, valor, e);

/** "92" → 92 (número); texto como "No marca" se queda igual. Evita el aviso de "número guardado como texto". */
function numOTexto(v: unknown): string | number {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") return v;
  const s = String(v).trim();
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : s;
}

function fechaCorta(v?: string | null): string {
  if (!v) return "";
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[3]}/${iso[2]}/${iso[1]}` : v;
}

function siguiente(mes: number, anio: number) {
  const nextMes = mes === 12 ? 1 : mes + 1;
  return { mesNombre: MESES[nextMes - 1] ?? "", anio: mes === 12 ? anio + 1 : anio };
}

/** Estima cuántas líneas ocupa un texto en una columna (Excel no autoajusta filas combinadas ni siempre al abrir). */
function lineas(texto: unknown, anchoCol: number): number {
  const capacidad = Math.max(4, Math.floor(anchoCol * 1.1) - 1);
  let n = 1;
  let actual = 0;
  for (const p of String(texto ?? "").split(/\s+/).filter(Boolean)) {
    if (actual === 0) actual = p.length;
    else if (actual + 1 + p.length <= capacidad) actual += 1 + p.length;
    else { n++; actual = p.length; }
    while (actual > capacidad) { n++; actual -= capacidad; }
  }
  return n;
}

async function dimensionesImagen(src: string): Promise<{ w: number; h: number } | null> {
  if (typeof Image === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function bloqueFirma(ws: Worksheet, fila: number, grupo: [number, number], f: FirmaOficial) {
  const [c1, c2] = grupo;
  ws.getRow(fila).height = 30;
  rango(ws, fila, c1, fila, c2, "F)", { bold: true, size: 11, h: "left", v: "bottom", wrap: false, borde: "inferior" });
  ws.getRow(fila + 1).height = 16;
  rango(ws, fila + 1, c1, fila + 1, c2, f.nombre || "", { bold: true, size: 11, borde: "ninguno", wrap: false });
  ws.getRow(fila + 2).height = 14;
  rango(ws, fila + 2, c1, fila + 2, c2, (f.cargo || "").toUpperCase(), { bold: true, size: 10, borde: "ninguno", wrap: false });
}

/** Arma el libro de Excel (sin descargarlo). Útil también para pruebas. */
export async function construirLibroCupones(reporte: ReporteCupones, firmas: FirmaOficial[] = []): Promise<Workbook> {
  const ExcelJS = (await import("exceljs")).default;
  const { encabezado, detalle, totales } = reporte;
  const mesNombre = (encabezado.mesNombre || "").toUpperCase();
  const sig = siguiente(encabezado.mes, encabezado.anio);

  const wb = new ExcelJS.Workbook();
  wb.creator = "Sistema de Vehículos";
  const nombreHoja = `Cupones ${mesNombre.charAt(0)}${mesNombre.slice(1).toLowerCase()} ${encabezado.anio}`.slice(0, 31);
  const ws = wb.addWorksheet(nombreHoja, {
    views: [{ state: "frozen", ySplit: 3, showGridLines: false }],
  });
  ANCHOS.forEach((w, i) => { ws.getColumn(i + 1).width = w; });

  /* ---- Título ---- */
  ws.getRow(1).height = 20;
  rango(ws, 1, 1, 1, TOTAL_COLS, `MES ${mesNombre} DE ${encabezado.anio}`, { bold: true, size: 11, fill: COLOR.blanco });

  /* ---- Encabezados (2 filas, con celdas combinadas) ---- */
  ws.getRow(2).height = 18;
  ws.getRow(3).height = 26;
  const H: Estilo = { bold: true, size: 9, fill: COLOR.header };
  const S: Estilo = { bold: true, size: 9, fill: COLOR.subheader };
  rango(ws, 2, 1, 3, 1, "FECHA", H);
  rango(ws, 2, 2, 3, 2, "NOMBRE DEL RESPONSABLE", H);
  rango(ws, 2, 3, 3, 3, "FIRMA", H);
  rango(ws, 2, 4, 2, 7, "DATOS DEL VEHICULO", H);
  rango(ws, 2, 8, 3, 8, "COMISION REALIZADA", H);
  rango(ws, 2, 9, 3, 9, "NOMBRE DE GASOLINERA", H);
  rango(ws, 2, 10, 2, 11, "DATOS DE CUPONES", H);
  rango(ws, 2, 12, 3, 12, "TOTAL CUPONES", H);
  rango(ws, 2, 13, 3, 13, "VALOR DE CUPON", H);
  rango(ws, 2, 14, 3, 14, "HABER", H);
  rango(ws, 2, 15, 3, 15, "SALDO", H);
  ["KILOMETRAJE", "PLACAS", "TIPO DE UNIDAD", "GALONAJE"].forEach((t, i) => celda(ws, 3, 4 + i, t, S));
  celda(ws, 3, 10, "DEL No.", S);
  celda(ws, 3, 11, "AL No.", S);

  /* ---- Fila "SE RECIBIERON CUPONES" ---- */
  let r = 4;
  ws.getRow(r).height = 18;
  rango(ws, r, 1, r, 9, "SE RECIBIERON CUPONES", { bold: true, fill: COLOR.subheader });
  celda(ws, r, 10, encabezado.cuponInicialDel ?? "", { bold: true, fmt: "0" });
  celda(ws, r, 11, encabezado.cuponInicialAl ?? "", { bold: true, fmt: "0" });
  celda(ws, r, 12, encabezado.totalRecibidos, { bold: true, fmt: "0" });
  celda(ws, r, 13, null, {});
  celda(ws, r, 14, Number(encabezado.valorCuponDefault ?? 0), { fill: COLOR.subheader, h: "right", fmt: FORMATO_Q });
  celda(ws, r, 15, Number(encabezado.haberInicial ?? 0), { h: "right", fmt: FORMATO_Q });
  r++;

  /* ---- Detalle ---- */
  const TEXTO: Estilo = { h: "left", indent: 1 };
  for (const c of detalle) {
    let alto = Math.max(
      lineas(c.responsable, ANCHOS[1]),
      lineas(c.gasolineraNombre, ANCHOS[8]),
      lineas(c.tipoUnidad ?? "Ambulancia", ANCHOS[5]),
    ) * 12.75 + 4;
    alto = Math.max(alto, 20);

    celda(ws, r, 1, fechaCorta(c.fecha), {});
    celda(ws, r, 2, c.responsable ?? "", TEXTO);
    celda(ws, r, 3, null, {});
    celda(ws, r, 4, numOTexto(c.kilometraje ?? "No marca"), { fmt: "General" });
    celda(ws, r, 5, c.placas ?? "", {});
    celda(ws, r, 6, c.tipoUnidad ?? "Ambulancia", {});
    celda(ws, r, 7, c.galonaje != null ? Number(c.galonaje) : "", { fmt: "0.00" });
    celda(ws, r, 8, numOTexto(c.comisionNo), { fmt: "General" });
    celda(ws, r, 9, c.gasolineraNombre ?? "", TEXTO);
    celda(ws, r, 10, c.cuponDel, { bold: true, fmt: "0" });
    celda(ws, r, 11, c.cuponAl, { bold: true, fmt: "0" });
    celda(ws, r, 12, c.totalCupones, { bold: true, fmt: "0" });
    celda(ws, r, 13, Number(c.valorCupon ?? 0), { bold: true, fmt: FORMATO_Q });
    celda(ws, r, 14, Number(c.haber ?? 0), { h: "right", fmt: FORMATO_Q });
    celda(ws, r, 15, Number(c.saldo ?? 0), { h: "right", fmt: FORMATO_Q });

    /* Firma capturada (imagen) dentro de la celda de FIRMA */
    const m = typeof c.firmaBase64 === "string" ? c.firmaBase64.match(/^data:image\/(png|jpe?g|gif);base64,/i) : null;
    if (c.firmaBase64 && m) {
      alto = Math.max(alto, 36);
      const ext = (m[1].toLowerCase() === "jpg" ? "jpeg" : m[1].toLowerCase()) as "png" | "jpeg" | "gif";
      const dim = (await dimensionesImagen(c.firmaBase64)) ?? { w: 120, h: 60 };
      const celdaW = ANCHOS[2] * 7 + 5;
      const celdaH = (alto * 96) / 72;
      const s = Math.min((celdaW - 6) / dim.w, (celdaH - 6) / dim.h);
      const w = dim.w * s;
      const h = dim.h * s;
      const id = wb.addImage({ base64: c.firmaBase64, extension: ext });
      ws.addImage(id, {
        tl: { col: 2 + (celdaW - w) / 2 / celdaW, row: r - 1 + (celdaH - h) / 2 / celdaH },
        ext: { width: w, height: h },
        editAs: "oneCell",
      });
    }
    ws.getRow(r).height = alto;
    r++;
  }

  /* ---- 3 filas separadoras con borde (igual que la impresión) ---- */
  for (let i = 0; i < 3; i++) {
    ws.getRow(r).height = 10.5;
    rango(ws, r, 1, r, TOTAL_COLS, null, {});
    r++;
  }

  /* ---- Totales ---- */
  const etiqueta: Estilo = { bold: true, h: "right", indent: 1 };
  const filaTotal = (texto: string, cupones: number, haber: number, saldo: number) => {
    ws.getRow(r).height = 18;
    rango(ws, r, 1, r, 11, texto, etiqueta);
    celda(ws, r, 12, cupones, { bold: true, fmt: "0" });
    celda(ws, r, 13, Number(encabezado.valorCuponDefault ?? 0), { bold: true, fmt: FORMATO_Q });
    celda(ws, r, 14, haber, { bold: true, h: "right", fmt: FORMATO_Q });
    celda(ws, r, 15, saldo, { bold: true, h: "right", fmt: FORMATO_Q });
    r++;
  };
  filaTotal(`TOTAL GASTADOS EN EL MES DE ${mesNombre} ${encabezado.anio}`, totales.totalGastados, totales.totalHaber, totales.saldoFinal);
  filaTotal(`TOTAL EN SALDOS PARA MES DE ${sig.mesNombre} DE ${sig.anio}`, totales.cuponesRestantes, 0, totales.saldoParaSiguienteMes);
  filaTotal(`VAN PARA EL MES DE ${sig.mesNombre} DE ${sig.anio}`, totales.cuponesRestantes, 0, totales.saldoParaSiguienteMes);

  /* ---- Firmas de la directiva ---- */
  r += 3;
  firmas.slice(0, 3).forEach((f, i) => bloqueFirma(ws, r, GRUPOS_FIRMA[i], f));
  r += 3;
  for (const f of firmas.slice(3)) {
    r += 2;
    bloqueFirma(ws, r, GRUPOS_FIRMA[1], f);
    r += 3;
  }
  const ultimaFila = r - 1;

  /* ---- Configuración de impresión: horizontal, ajustada al ancho de la hoja ---- */
  ws.pageSetup = {
    orientation: "landscape",
    paperSize: PAPEL_EXCEL as unknown as PaperSize,
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:O${ultimaFila}`,
    printTitlesRow: "1:3",
    margins: { left: 0.315, right: 0.315, top: 0.315, bottom: 0.315, header: 0.2, footer: 0.2 },
  };
  return wb;
}

export function nombreArchivoCupones(reporte: ReporteCupones): string {
  const mes = (reporte.encabezado.mesNombre || String(reporte.encabezado.mes)).toUpperCase().replace(/\s+/g, "_");
  return `Reporte_Cupones_${mes}_${reporte.encabezado.anio}.xlsx`;
}

/** Genera el Excel y lo descarga en el navegador. */
export async function descargarReporteCuponesExcel(reporte: ReporteCupones, firmas: FirmaOficial[] = []): Promise<void> {
  const wb = await construirLibroCupones(reporte, firmas);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivoCupones(reporte);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
