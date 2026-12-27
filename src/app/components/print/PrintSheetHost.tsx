import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { PrintSheet } from "./PrintSheet";
import { injectPrintPageRule, setPrintTitle } from "./printFormat";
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
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const tituloRef = useRef(titulo);
  tituloRef.current = titulo;

  useEffect(() => {
    if (!state) return;
    const removePageRule = injectPrintPageRule("letter", "landscape");
    const restoreTitle = setPrintTitle(tituloRef.current);
    const handleAfterPrint = () => {
      onCloseRef.current?.();
    };
    window.addEventListener("afterprint", handleAfterPrint);
    const timer = setTimeout(() => window.print(), 150);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("afterprint", handleAfterPrint);
      removePageRule();
      restoreTitle();
    };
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
