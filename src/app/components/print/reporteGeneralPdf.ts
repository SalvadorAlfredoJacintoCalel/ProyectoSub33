import type { jsPDF } from "jspdf";
import type { FirmaOficial } from "./firmasOficiales";

export interface ReporteGeneralPdfParams {
  titulo: string;
  columnas: string[];
  filas: string[][];
  firmas: FirmaOficial[];
}

const PAGE_W = 841.89;
const PAGE_H = 595.28;
const MARGIN_X = 42.52;
const MARGIN_Y = 42.52;
const TABLE_W = PAGE_W - MARGIN_X * 2;
const LINEA = 11.5;
const PAD_H = 3.5;
const PAD_V = 4;
const H_TITULO = 16;
const H_FILA_BASE = LINEA + PAD_V * 2;

const DELGADO = 0.5;
const GRUESO = 2;

const FIRMA_LINEA_H = 22 * 0.75;
const FIRMA_NOMBRE_H = 11 * 1.25 * 0.75;
const FIRMA_CARGO_H = 10 * 1.25 * 0.75;
const FIRMA_BLOQUE_H = FIRMA_LINEA_H + 3 * 0.75 + FIRMA_NOMBRE_H + FIRMA_CARGO_H;
const FIRMA_SEPARACION_FILAS = 14 * 0.75;
const FIRMA_GROSOR = 0.75;
const FIRMAS_MARGEN_SUPERIOR = 60;

function linea(doc: jsPDF, x1: number, y1: number, x2: number, y2: number, ancho: number) {
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(ancho);
  doc.line(x1, y1, x2, y2);
}

function relleno(doc: jsPDF, x: number, y: number, w: number, h: number, color: [number, number, number]) {
  doc.setFillColor(color[0], color[1], color[2]);
  doc.rect(x, y, w, h, "F");
}

function bordes(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  lados: { top?: number; right?: number; bottom?: number; left?: number }
) {
  if (lados.top) linea(doc, x, y, x + w, y, lados.top);
  if (lados.right) linea(doc, x + w, y, x + w, y + h, lados.right);
  if (lados.bottom) linea(doc, x, y + h, x + w, y + h, lados.bottom);
  if (lados.left) linea(doc, x, y, x, y + h, lados.left);
}

function texto(doc: jsPDF, valor: string, x: number, y: number, align: "left" | "center" | "right") {
  doc.text(valor, x, y, { align });
}

function calcularAnchos(columnas: string[], filas: string[][]): number[] {
  const n = columnas.length;
  if (n === 0) return [];
  const pesos = columnas.map((columna, i) => {
    const largoHeader = columna.length;
    let maxFila = 0;
    for (const fila of filas.slice(0, 150)) {
      const largo = String(fila[i] ?? "").length;
      if (largo > maxFila) maxFila = largo;
    }
    const largo = Math.min(30, Math.max(8, largoHeader, maxFila));
    return Math.pow(largo, 0.68);
  });
  const total = pesos.reduce((acc, p) => acc + p, 0) || 1;
  return pesos.map((p) => (TABLE_W * p) / total);
}

function dibujarEncabezado(
  doc: jsPDF,
  y: number,
  titulo: string,
  columnas: string[],
  anchos: number[]
): number {
  relleno(doc, MARGIN_X, y, TABLE_W, H_TITULO, [255, 255, 0]);
  bordes(doc, MARGIN_X, y, TABLE_W, H_TITULO, { top: GRUESO, left: GRUESO, right: GRUESO });
  doc.setFont("times", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(0, 0, 0);
  texto(doc, titulo, MARGIN_X + TABLE_W / 2, y + H_TITULO / 2 + 3.2, "center");
  y += H_TITULO;

  const xColumnas: number[] = [];
  let cursor = MARGIN_X;
  for (const ancho of anchos) {
    xColumnas.push(cursor);
    cursor += ancho;
  }

  doc.setFont("times", "bold");
  doc.setFontSize(9);
  const lineasHeaders = columnas.map((columna, i) =>
    doc.splitTextToSize(columna.toUpperCase(), Math.max(10, anchos[i] - PAD_H * 2))
  );
  const maxLineas = Math.max(1, ...lineasHeaders.map((l) => l.length));
  const hHeader = maxLineas * LINEA + 4;

  for (let i = 0; i < columnas.length; i += 1) {
    relleno(doc, xColumnas[i], y, anchos[i], hHeader, [255, 255, 0]);
    bordes(doc, xColumnas[i], y, anchos[i], hHeader, {
      top: DELGADO,
      bottom: GRUESO,
      left: i === 0 ? GRUESO : DELGADO,
      right: i === columnas.length - 1 ? GRUESO : DELGADO,
    });
  }

  doc.setFont("times", "bold");
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  const yTexto = y + (hHeader - maxLineas * LINEA) / 2 + LINEA * 0.75;
  for (let i = 0; i < columnas.length; i += 1) {
    const lineas = lineasHeaders[i];
    for (let j = 0; j < lineas.length; j += 1) {
      texto(doc, lineas[j], xColumnas[i] + anchos[i] / 2, yTexto + j * LINEA, "center");
    }
  }
  return y + hHeader;
}

function dibujarFilas(
  doc: jsPDF,
  y: number,
  titulo: string,
  columnas: string[],
  anchos: number[],
  filas: string[][],
  limiteY: number
): number {
  const xColumnas: number[] = [];
  let cursor = MARGIN_X;
  for (const ancho of anchos) {
    xColumnas.push(cursor);
    cursor += ancho;
  }

  const medirFila = (fila: string[]) => {
    doc.setFont("times", "normal");
    doc.setFontSize(8.5);
    const lineas = columnas.map((_, i) =>
      doc.splitTextToSize(String(fila[i] ?? "—"), Math.max(8, anchos[i] - PAD_H * 2))
    );
    const maxLineas = Math.max(1, ...lineas.map((l) => l.length));
    return { lineas, maxLineas, h: Math.max(H_FILA_BASE, maxLineas * LINEA + PAD_V * 2) };
  };

  for (const fila of filas) {
    const medida = medirFila(fila);
    if (y + medida.h > limiteY) {
      doc.addPage();
      y = MARGIN_Y;
      y = dibujarEncabezado(doc, y, titulo, columnas, anchos);
    }

    doc.setFont("times", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(0, 0, 0);
    const yTexto = y + (medida.h - medida.maxLineas * LINEA) / 2 + LINEA * 0.75;

    for (let i = 0; i < columnas.length; i += 1) {
      relleno(doc, xColumnas[i], y, anchos[i], medida.h, [255, 255, 255]);
      bordes(doc, xColumnas[i], y, anchos[i], medida.h, {
        top: 0,
        bottom: DELGADO,
        left: i === 0 ? GRUESO : DELGADO,
        right: i === columnas.length - 1 ? GRUESO : DELGADO,
      });
      const lineas = medida.lineas[i];
      for (let j = 0; j < lineas.length; j += 1) {
        texto(doc, lineas[j], xColumnas[i] + anchos[i] / 2, yTexto + j * LINEA, "center");
      }
    }
    y += medida.h;
  }

  if (filas.length === 0) {
    const hVacio = LINEA + 28;
    bordes(doc, MARGIN_X, y, TABLE_W, hVacio, { top: 0, bottom: GRUESO, left: GRUESO, right: GRUESO });
    doc.setFont("times", "italic");
    doc.setFontSize(9.5);
    doc.setTextColor(120, 120, 120);
    texto(doc, "Sin registros para los filtros seleccionados.", MARGIN_X + TABLE_W / 2, y + hVacio / 2 + 3, "center");
    return y + hVacio;
  }

  return y;
}

function dibujarTotal(doc: jsPDF, y: number, total: number): number {
  const hTotal = H_FILA_BASE;
  relleno(doc, MARGIN_X, y, TABLE_W, hTotal, [255, 255, 0]);
  bordes(doc, MARGIN_X, y, TABLE_W, hTotal, { top: GRUESO, bottom: GRUESO, left: GRUESO, right: GRUESO });
  doc.setFont("times", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(0, 0, 0);
  const etiqueta = "Total de registros";
  const cifra = String(total);
  const anchoTexto = doc.getTextWidth(etiqueta) + doc.getTextWidth(cifra) + 26;
  const inicio = MARGIN_X + (TABLE_W - anchoTexto) / 2;
  texto(doc, etiqueta, inicio, y + hTotal / 2 + 3.2, "left");
  texto(doc, cifra, inicio + anchoTexto, y + hTotal / 2 + 3.2, "right");
  return y + hTotal;
}

function alturaFirmas(n: number): number {
  return FIRMA_BLOQUE_H + (n > 3 ? FIRMA_SEPARACION_FILAS + FIRMA_BLOQUE_H : 0);
}

function dibujarFirma(doc: jsPDF, firma: FirmaOficial, x: number, y: number, w: number) {
  const yLinea = y + FIRMA_LINEA_H;
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.25);
  const wF = doc.getTextWidth("F)");
  doc.text("F)", x, yLinea - 1.5);
  doc.setDrawColor(0, 0, 0);
  doc.setLineCap("butt");
  linea(doc, x + wF + 2.25, yLinea, x + w, yLinea, FIRMA_GROSOR);

  doc.setFontSize(8.25);
  doc.text(firma.nombre || "\u00A0", x + w / 2, yLinea + 2.25 + FIRMA_NOMBRE_H * 0.72, { align: "center" });
  doc.setFontSize(7.5);
  doc.text((firma.cargo || "").toUpperCase(), x + w / 2, yLinea + 2.25 + FIRMA_NOMBRE_H + FIRMA_CARGO_H * 0.72, { align: "center" });
}

function dibujarFirmas(doc: jsPDF, firmas: FirmaOficial[], y: number) {
  const contenedor = TABLE_W / 0.75;
  const top = firmas.slice(0, 3);
  const bottom = firmas.slice(3);
  const gap = 16;
  const n = top.length;
  if (n > 0) {
    const ancho = Math.min(280, Math.max(110, (contenedor - gap * (n - 1)) / n));
    const libre = Math.max(0, contenedor - n * ancho - gap * (n - 1));
    top.forEach((firma, i) => {
      const xPx = libre / (2 * n) + i * (ancho + libre / n + gap);
      dibujarFirma(doc, firma, MARGIN_X + xPx * 0.75, y, ancho * 0.75);
    });
  }
  if (bottom.length > 0) {
    const ancho = 240;
    const yB = y + FIRMA_BLOQUE_H + FIRMA_SEPARACION_FILAS;
    const totalPx = bottom.length * ancho;
    bottom.forEach((firma, i) => {
      const xPx = (contenedor - totalPx) / 2 + i * ancho;
      dibujarFirma(doc, firma, MARGIN_X + xPx * 0.75, yB, ancho * 0.75);
    });
  }
}

export async function construirPdfReporteGeneral(params: ReporteGeneralPdfParams): Promise<jsPDF> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  doc.setProperties({ title: params.titulo });

  const columns = params.columnas.length > 0 ? params.columnas : ["Sin columnas"];
  const filas = params.columnas.length > 0 ? params.filas : [];
  const anchos = calcularAnchos(columns, filas);

  const limiteY = PAGE_H - MARGIN_Y - 95;
  let y = MARGIN_Y;
  y = dibujarEncabezado(doc, y, params.titulo, columns, anchos);
  y = dibujarFilas(doc, y, params.titulo, columns, anchos, filas, limiteY);

  if (y + H_FILA_BASE > limiteY) {
    doc.addPage();
    y = MARGIN_Y;
    y = dibujarEncabezado(doc, y, params.titulo, columns, anchos);
  }
  y = dibujarTotal(doc, y, filas.length);

  if (params.firmas.length > 0) {
    const hFirmas = FIRMAS_MARGEN_SUPERIOR + alturaFirmas(params.firmas.length);
    if (y + hFirmas > PAGE_H - MARGIN_Y) {
      doc.addPage();
      y = MARGIN_Y;
    } else {
      y += FIRMAS_MARGEN_SUPERIOR;
    }
    dibujarFirmas(doc, params.firmas, y);
  }

  return doc;
}

export async function generarPdfReporteGeneral(params: ReporteGeneralPdfParams): Promise<Blob> {
  const doc = await construirPdfReporteGeneral(params);
  return doc.output("blob");
}
