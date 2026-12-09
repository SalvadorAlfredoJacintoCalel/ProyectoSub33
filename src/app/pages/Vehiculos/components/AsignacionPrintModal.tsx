import { useEffect } from "react";
import { createPortal } from "react-dom";
import { injectPrintPageRule } from "@/app/components/print/printFormat";
import type { AsignacionMantenimiento } from "@/types/vehiculos";
import { AsignacionPrintSheet } from "./AsignacionPrintSheet";

interface Props {
  open: boolean;
  onClose: () => void;
  asignacion: AsignacionMantenimiento | null;
}

export function AsignacionPrintModal({ open, onClose, asignacion }: Props) {
  const listo = Boolean(asignacion);

  useEffect(() => {
    if (!open || !listo) return;
    injectPrintPageRule("letter", "portrait");
    const timer = setTimeout(() => {
      window.print();
      onClose();
    }, 150);
    return () => clearTimeout(timer);
  }, [open, listo, onClose]);

  if (!open || !listo) return null;

  return createPortal(
    <div className="print-sheet">
      <AsignacionPrintSheet asignacion={asignacion as AsignacionMantenimiento} size="letter" orientation="portrait" />
    </div>,
    document.body,
  );
}
