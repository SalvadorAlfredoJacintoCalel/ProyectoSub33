export type PrintSize = "letter" | "A4";
export type PrintOrientation = "portrait" | "landscape";

/**
 * Regla `@page` con margen 0: es el mecanismo de CSS para que el navegador NO imprima
 * fecha, título, URL ni paginación en los márgenes. El margen real de cada hoja se aplica
 * como `padding` dentro de la propia hoja, por eso el diseño no cambia.
 */
export function buildPageCss(size: PrintSize, orientation: PrintOrientation): string {
  return `@page { size: ${size} ${orientation}; margin: 0 !important; } @media print { @page { size: ${size} ${orientation}; margin: 0 !important; } }`;
}

const PRINT_RULE_ID = "print-page-rule";
/** Ids de reglas antiguas que deben desaparecer para que no compitan con la activa. */
const LEGACY_RULE_IDS = ["ic-print-page-rule"];

/**
 * Deja UNA sola regla `@page` en el <head> (borra la anterior y las antiguas) y devuelve una
 * función para retirarla cuando termine la impresión. Úsala dentro de un useEffect:
 *   const removePageRule = injectPrintPageRule("letter", "landscape");
 *   return () => removePageRule();
 */
export function injectPrintPageRule(size: PrintSize, orientation: PrintOrientation): () => void {
  if (typeof document === "undefined") return () => {};
  [PRINT_RULE_ID, ...LEGACY_RULE_IDS].forEach((id) => document.getElementById(id)?.remove());
  const el = document.createElement("style");
  el.id = PRINT_RULE_ID;
  el.textContent =
    buildPageCss(size, orientation) +
    " @media print { html, body { margin: 0 !important; padding: 0 !important; } }";
  document.head.appendChild(el);
  return () => el.remove();
}

/**
 * Pone un título limpio mientras se imprime (en lugar del título de la pestaña, "Sub33") y lo
 * restaura al terminar. Además es el nombre que el navegador sugiere al guardar como PDF.
 * Devuelve la función que restaura el título anterior.
 */
export function setPrintTitle(title: string): () => void {
  if (typeof document === "undefined") return () => {};
  const previous = document.title;
  if (title.trim()) document.title = title.trim();
  return () => {
    document.title = previous;
  };
}
