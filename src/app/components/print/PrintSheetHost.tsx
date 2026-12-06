import { useEffect } from "react";
import { createPortal } from "react-dom";
import { PrintSheet } from "./PrintSheet";
import { injectPrintPageRule } from "./printFormat";
import type { FirmaOficial } from "./firmasOficiales";
import type { PrintListState } from "./usePrintList";

interface PrintSheetHostProps {
  titulo: string;
  impresoPor: string;
  filtros?: string;
  firmas?: FirmaOficial[];
  state: PrintListState | null;
  onClose?: () => void;
}

export function PrintSheetHost({ titulo, impresoPor, filtros, firmas, state, onClose }: PrintSheetHostProps) {
  useEffect(() => {
    if (!state) return;
    injectPrintPageRule("letter", "landscape");
    const timer = setTimeout(() => {
      window.print();
      if (onClose) onClose();
    }, 150);
    return () => clearTimeout(timer);
  }, [state]);

  if (!state) return null;

  return createPortal(
    <div className="print-sheet">
      <PrintSheet
        titulo={titulo}
        filtros={filtros}
        impresoPor={impresoPor}
        firmas={firmas}
        columnas={state.columnas}
        filas={state.filas}
        totalRegistros={state.total}
        size="letter"
        orientation="landscape"
      />
    </div>,
    document.body,
  );
}
