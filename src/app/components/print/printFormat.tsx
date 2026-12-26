export type PrintSize = "letter";
export type PrintOrientation = "portrait" | "landscape";

/**
 * Regla `@page` estandarizada a hoja Carta (8.5in x 11in) con margen 0 para
 * suprimir los encabezados/pies automáticos del navegador (fecha, título, URL y
 * paginación). El margen real se aplica como `padding` dentro de cada hoja.
 */
export function buildPageCss(size: PrintSize, orientation: PrintOrientation): string {
  return `@page { size: ${size} ${orientation}; margin: 0 !important; } @media print { @page { size: ${size} ${orientation}; margin: 0 !important; } }`;
}

const PRINT_RULE_ID = "print-page-rule";

/** Inyecta (o actualiza) la regla `@page` en el `<head>` antes de imprimir. */
export function injectPrintPageRule(size: PrintSize, orientation: PrintOrientation): void {
  if (typeof document === "undefined") return;
  let el = document.getElementById(PRINT_RULE_ID) as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement("style");
    el.id = PRINT_RULE_ID;
    document.head.appendChild(el);
  }
  el.textContent = buildPageCss(size, orientation);
}
