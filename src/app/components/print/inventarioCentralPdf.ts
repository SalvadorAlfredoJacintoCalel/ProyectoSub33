import type { jsPDF } from "jspdf";
import type { FirmaOficial } from "./firmasOficiales";

/* ============================================================================
   PDF del reporte central de inventario (A4 horizontal) con el MISMO diseño de
   la hoja HTML anterior: título y encabezados amarillos, bordes, total y firmas.

   Por qué un PDF: el navegador agrega fecha, título y URL al imprimir una PÁGINA
   web y el CSS no puede impedirlo de forma confiable. El visor de PDF del
   navegador imprime el documento tal cual, sin esos textos.
   ============================================================================ */

export interface InventarioCentralPrintRow {
  subestacion: string;
  codigo: string;
  descripcion: string;
  valor: number;
}

export interface InventarioCentralPdfParams {
  rows: InventarioCentralPrintRow[];
  firmas: FirmaOficial[];
  titulo: string;
  anio: number;
}

/** "iframe": abre el diálogo de impresión directo. "pestana": abre el PDF en una pestaña nueva. */
export const MODO_IMPRESION: "iframe" | "pestana" = "iframe";

/* ---- Medidas (1 px CSS = 0.75 pt). Equivalen al CSS original `.ic-print-sheet`. ---- */
const PAGE_W = 841.89; // A4 horizontal
const PAGE_H = 595.28;
const MARGIN_X = 0.709 * 72;
const MARGIN_Y = 0.748 * 72;
const TABLE_W = PAGE_W - MARGIN_X * 2;
const COLS_PCT = [9.14, 11.27, 59.2, 20.4];
const COLS_W = COLS_PCT.map((p) => (TABLE_W * p) / 100);

const FUENTE_TABLA = "times";
const TAM = 10; // 10pt
const LINEA = TAM * 1.2; // line-height 1.2
const PAD_V = 4.5; // 6px
const PAD_H = 4.5; // 6px
const PAD_VALOR = 7.5; // 10px
const FINO = 0.75; // 1px
const GRUESO = 1.5; // 2px
const H_ENCABEZADO = LINEA + 3; // padding 2px
const H_VACIO = LINEA + 33; // padding 22px
const AMARILLO: [number, number, number] = [255, 255, 0];
const LIMITE_Y = PAGE_H - MARGIN_Y;

const formatNumero = (n: number) =>
  (Number(n) || 0).toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatQ = (n: number) => "Q. " + formatNumero(n);

/* ---- Primitivas de dibujo ---- */
function linea(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, grosor: number) {
  doc.setLineWidth(grosor);
  doc.line(x1, y1, x2, y2);
}

function relleno(doc: jsPDF, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...AMARILLO);
  doc.rect(x, y, w, h, "F");
}

/** Dibuja el borde de una celda con grosor distinto por lado (como border-collapse del HTML). */
function bordes(
  doc: jsPDF, x: number, y: number, w: number, h: number,
  g: { t: number; r: number; b: number; l: number },
) {
  doc.setDrawColor(0, 0, 0);
  doc.setLineCap("square");
  if (g.t) linea(doc, x, y, x + w, y, g.t);
  if (g.b) linea(doc, x, y + h, x + w, y + h, g.b);
  if (g.l) linea(doc, x, y, x, y + h, g.l);
  if (g.r) linea(doc, x + w, y, x + w, y + h, g.r);
}

function textoLinea(
  doc: jsPDF, texto: string, x: number, yCentro: number, align: "left" | "center" | "right",
) {
  doc.text(texto, x, yCentro, { align, baseline: "middle" });
}

/* ---- Encabezado de la tabla (título + nombres de columna), se repite en cada hoja ---- */
function dibujarEncabezado(doc: jsPDF, y: number, titulo: string): number {
  const x0 = MARGIN_X;
  doc.setTextColor(0, 0, 0);
  doc.setFont(FUENTE_TABLA, "bold");
  doc.setFontSize(TAM);

  // Fila de título
  relleno(doc, x0, y, TABLE_W, H_ENCABEZADO);
  bordes(doc, x0, y, TABLE_W, H_ENCABEZADO, { t: GRUESO, r: GRUESO, b: FINO, l: GRUESO });
  textoLinea(doc, titulo, x0 + TABLE_W / 2, y + H_ENCABEZADO / 2, "center");
  y += H_ENCABEZADO;

  // Fila de columnas
  const nombres = ["Sub.", "Codigo", "Descripcion del activo", "Valor"];
  let x = x0;
  COLS_W.forEach((w, i) => {
    relleno(doc, x, y, w, H_ENCABEZADO);
    bordes(doc, x, y, w, H_ENCABEZADO, { t: FINO, r: GRUESO, b: GRUESO, l: GRUESO });
    if (i === 2) textoLinea(doc, nombres[i], x + 4, y + H_ENCABEZADO / 2, "left");
    else textoLinea(doc, nombres[i], x + w / 2, y + H_ENCABEZADO / 2, "center");
    x += w;
  });
  return y + H_ENCABEZADO;
}

/* ---- Bloque de firmas de la directiva (3 arriba + 1 abajo centrada) ---- */
const FIRMA_LINEA_H = 22 * 0.75;
const FIRMA_NOMBRE_H = 11 * 1.25 * 0.75;
const FIRMA_CARGO_H = 10 * 1.25 * 0.75;
const FIRMA_BLOQUE_H = FIRMA_LINEA_H + 3 * 0.75 + FIRMA_NOMBRE_H + FIRMA_CARGO_H;
const FIRMA_SEPARACION_FILAS = 14 * 0.75;
const FIRMAS_MARGEN_SUPERIOR = 60; // 60pt

function alturaFirmas(n: number): number {
  return FIRMA_BLOQUE_H + (n > 3 ? FIRMA_SEPARACION_FILAS + FIRMA_BLOQUE_H : 0);
}

function dibujarFirma(doc: jsPDF, f: FirmaOficial, x: number, y: number, w: number) {
  const yLinea = y + FIRMA_LINEA_H;
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.25);
  const wF = doc.getTextWidth("F)");
  doc.text("F)", x, yLinea - 1.5);
  doc.setDrawColor(0, 0, 0);
  doc.setLineCap("butt");
  linea(doc, x + wF + 2.25, yLinea, x + w, yLinea, FINO);

  doc.setFontSize(8.25);
  doc.text(f.nombre || "\u00A0", x + w / 2, yLinea + 2.25 + FIRMA_NOMBRE_H * 0.72, { align: "center" });
  doc.setFontSize(7.5);
  doc.text((f.cargo || "").toUpperCase(), x + w / 2, yLinea + 2.25 + FIRMA_NOMBRE_H + FIRMA_CARGO_H * 0.72, { align: "center" });
}

function dibujarFirmas(doc: jsPDF, firmas: FirmaOficial[], y: number) {
  const contenedor = TABLE_W / 0.75; // ancho en px CSS
  const top = firmas.slice(0, 3);
  const bottom = firmas.slice(3);
  const gap = 16;
  const n = top.length;
  if (n > 0) {
    const ancho = Math.min(280, Math.max(110, (contenedor - gap * (n - 1)) / n));
    const libre = Math.max(0, contenedor - n * ancho - gap * (n - 1));
    top.forEach((f, i) => {
      const xPx = libre / (2 * n) + i * (ancho + libre / n + gap);
      dibujarFirma(doc, f, MARGIN_X + xPx * 0.75, y, ancho * 0.75);
    });
  }
  if (bottom.length > 0) {
    const ancho = 240;
    const yB = y + FIRMA_BLOQUE_H + FIRMA_SEPARACION_FILAS;
    const totalPx = bottom.length * ancho;
    bottom.forEach((f, i) => {
      const xPx = (contenedor - totalPx) / 2 + i * ancho;
      dibujarFirma(doc, f, MARGIN_X + xPx * 0.75, yB, ancho * 0.75);
    });
  }
}

/** Construye el documento PDF (A4 horizontal). */
export async function construirPdfInventarioCentral(p: InventarioCentralPdfParams): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4", compress: true });
  doc.setProperties({ title: p.titulo });

  let y = dibujarEncabezado(doc, MARGIN_Y, p.titulo);
  const x0 = MARGIN_X;

  const nuevaHoja = () => {
    doc.addPage("a4", "landscape");
    y = dibujarEncabezado(doc, MARGIN_Y, p.titulo);
  };

  /* ---- Filas ---- */
  doc.setFont(FUENTE_TABLA, "normal");
  doc.setFontSize(TAM);

  if (p.rows.length === 0) {
    if (y + H_VACIO > LIMITE_Y) nuevaHoja();
    doc.setFont(FUENTE_TABLA, "normal");
    doc.setFontSize(TAM);
    doc.setTextColor(102, 102, 102);
    textoLinea(doc, "Sin activos registrados.", x0 + TABLE_W / 2, y + H_VACIO / 2, "center");
    bordes(doc, x0, y, TABLE_W, H_VACIO, { t: 0, r: FINO, b: FINO, l: FINO });
    y += H_VACIO;
  }

  for (const r of p.rows) {
    doc.setFont(FUENTE_TABLA, "normal");
    doc.setFontSize(TAM);
    const desc = doc.splitTextToSize(r.descripcion || "", COLS_W[2] - PAD_H * 2) as string[];
    const lineas = Math.max(1, desc.length);
    const h = lineas * LINEA + PAD_V * 2;
    if (y + h > LIMITE_Y) {
      nuevaHoja();
      doc.setFont(FUENTE_TABLA, "normal");
      doc.setFontSize(TAM);
    }
    doc.setTextColor(0, 0, 0);

    let x = x0;
    COLS_W.forEach((w, i) => {
      bordes(doc, x, y, w, h, { t: 0, r: FINO, b: FINO, l: FINO });
      x += w;
    });

    const yc = y + h / 2;
    textoLinea(doc, r.subestacion || "33", x0 + COLS_W[0] / 2, yc, "center");
    textoLinea(doc, r.codigo || "\u2014", x0 + COLS_W[0] + COLS_W[1] / 2, yc, "center");
    const inicio = yc - (lineas * LINEA) / 2 + LINEA / 2;
    desc.forEach((t, i) => textoLinea(doc, t, x0 + COLS_W[0] + COLS_W[1] + PAD_H, inicio + i * LINEA, "left"));
    textoLinea(doc, formatQ(r.valor), x0 + TABLE_W - PAD_VALOR, yc, "right");
    y += h;
  }

  /* ---- Fila de total ---- */
  if (y + H_ENCABEZADO > LIMITE_Y) nuevaHoja();
  const total = p.rows.reduce((acc, r) => acc + (Number(r.valor) || 0), 0);
  bordes(doc, x0, y, COLS_W[0], H_ENCABEZADO, { t: GRUESO, r: GRUESO, b: GRUESO, l: GRUESO });
  bordes(doc, x0 + COLS_W[0], y, COLS_W[1], H_ENCABEZADO, { t: GRUESO, r: GRUESO, b: GRUESO, l: GRUESO });
  const xy = x0 + COLS_W[0] + COLS_W[1];
  const wy = COLS_W[2] + COLS_W[3];
  relleno(doc, xy, y, wy, H_ENCABEZADO);
  bordes(doc, xy, y, wy, H_ENCABEZADO, { t: GRUESO, r: GRUESO, b: GRUESO, l: GRUESO });
  doc.setFont(FUENTE_TABLA, "bold");
  doc.setFontSize(TAM);
  doc.setTextColor(0, 0, 0);
  const etiqueta = `Total de Inventario (${p.anio})`;
  const cifra = formatNumero(total);
  const separacion = TAM * 3.2;
  const wTotal = doc.getTextWidth(etiqueta) + separacion + doc.getTextWidth(cifra);
  const xt = xy + (wy - wTotal) / 2;
  doc.text(etiqueta, xt, y + H_ENCABEZADO / 2, { baseline: "middle" });
  doc.text(cifra, xt + doc.getTextWidth(etiqueta) + separacion, y + H_ENCABEZADO / 2, { baseline: "middle" });
  y += H_ENCABEZADO;

  /* ---- Firmas ---- */
  const necesario = FIRMAS_MARGEN_SUPERIOR + alturaFirmas(p.firmas.length);
  if (p.firmas.length > 0) {
    if (y + necesario > LIMITE_Y) {
      doc.addPage("a4", "landscape");
      y = MARGIN_Y;
    } else {
      y += FIRMAS_MARGEN_SUPERIOR;
    }
    dibujarFirmas(doc, p.firmas, y);
  }
  return doc;
}

export async function generarPdfInventarioCentral(p: InventarioCentralPdfParams): Promise<Blob> {
  const doc = await construirPdfInventarioCentral(p);
  return doc.output("blob");
}

/* ---- Impresión del PDF ---- */
function abrirEnPestana(url: string, nombre: string) {
  const w = window.open(url, "_blank");
  if (!w) {
    // Si el navegador bloquea la ventana emergente, se descarga el archivo.
    const a = document.createElement("a");
    a.href = url;
    a.download = `${nombre}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

/**
 * Envía el PDF directo al diálogo de impresión del navegador (sin vista previa propia).
 * Al ser un PDF, no se imprimen fecha, título ni URL de la página.
 * Misma firma que usaban ReportesPage y las demás pantallas: imprimirPdf(blob, titulo).
 */
export async function imprimirPdf(blob: Blob, titulo: string): Promise<void> {
  const nombre = (titulo || "Inventario").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, "_").slice(0, 80);
  const url = URL.createObjectURL(blob);
  const liberar = () => URL.revokeObjectURL(url);

  if (MODO_IMPRESION === "pestana") {
    abrirEnPestana(url, nombre);
    window.setTimeout(liberar, 10 * 60 * 1000);
    return;
  }

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.cssText =
    "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;border:0;pointer-events:none";
  iframe.src = url;
  iframe.onload = () => {
    window.setTimeout(() => {
      try {
        const win = iframe.contentWindow;
        if (!win || typeof win.print !== "function") throw new Error("print no disponible");
        win.focus();
        win.print();
      } catch {
        abrirEnPestana(url, nombre);
      }
    }, 500);
  };
  document.body.appendChild(iframe);
  window.setTimeout(() => {
    iframe.remove();
    liberar();
  }, 10 * 60 * 1000);
}
