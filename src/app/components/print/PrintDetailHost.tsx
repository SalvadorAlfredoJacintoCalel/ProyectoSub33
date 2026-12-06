import { useEffect } from "react";
import { createPortal } from "react-dom";
import { PrintDetailSheet } from "./PrintDetailSheet";
import { injectPrintPageRule } from "./printFormat";
import type { PrintDetailState } from "./usePrintDetail";

interface PrintDetailHostProps {
  titulo: string;
  impresoPor: string;
  state: PrintDetailState | null;
  onClose?: () => void;
}

export function PrintDetailHost({ titulo, impresoPor, state, onClose }: PrintDetailHostProps) {
  useEffect(() => {
    if (!state) return;
    injectPrintPageRule("letter", "portrait");
    const timer = setTimeout(() => {
      window.print();
      if (onClose) onClose();
    }, 150);
    return () => clearTimeout(timer);
  }, [state]);

  if (!state) return null;

  return createPortal(
    <div className="print-sheet">
      <PrintDetailSheet
        titulo={titulo}
        impresoPor={impresoPor}
        campos={state.campos}
        size="letter"
        orientation="portrait"
      />
    </div>,
    document.body,
  );
}
