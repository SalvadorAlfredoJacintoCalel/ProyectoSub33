import { useEffect, useRef } from "react";
import type { FirmaOficial } from "./firmasOficiales";
import { generarPdfInventarioCentral, imprimirPdf, type InventarioCentralPrintRow } from "./inventarioCentralPdf";

export type { InventarioCentralPrintRow } from "./inventarioCentralPdf";

export function InventarioCentralPrintSheet({
  open, rows, firmas, titulo, anio, onClose,
}: {
  open: boolean;
  rows: InventarioCentralPrintRow[];
  firmas: FirmaOficial[];
  titulo: string;
  anio: number;
  onClose: () => void;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const datosRef = useRef({ rows, firmas, titulo, anio });
  datosRef.current = { rows, firmas, titulo, anio };

  useEffect(() => {
    if (!open) return;
    let cancelado = false;
    (async () => {
      try {
        const blob = await generarPdfInventarioCentral(datosRef.current);
        if (!cancelado) imprimirPdf(blob, datosRef.current.titulo);
      } catch (error) {
        console.error("No se pudo generar el PDF del inventario:", error);
        window.alert("No se pudo generar el PDF. Intenta de nuevo.");
      } finally {
        if (!cancelado) onCloseRef.current();
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [open]);

  return null;
}
