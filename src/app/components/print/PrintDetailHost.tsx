import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { PrintDetailSheet } from "./PrintDetailSheet";
import { injectPrintPageRule, setPrintTitle } from "./printFormat";
import type { PrintDetailState } from "./usePrintDetail";

interface PrintDetailHostProps {
  titulo: string;
  impresoPor: string;
  state: PrintDetailState | null;
  onClose?: () => void;
}

export function PrintDetailHost({ titulo, impresoPor, state, onClose }: PrintDetailHostProps) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const tituloRef = useRef(titulo);
  tituloRef.current = titulo;

  useEffect(() => {
    if (!state) return;
    const removePageRule = injectPrintPageRule("letter", "portrait");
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
