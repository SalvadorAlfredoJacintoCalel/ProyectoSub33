import { useEffect } from "react";
import { createPortal } from "react-dom";
import { injectPrintPageRule } from "@/app/components/print/printFormat";
import type { AsignacionMantenimiento, Vehiculo, VehiculoMantenimiento } from "@/types/vehiculos";
import { MantenimientoPrintSheet } from "./MantenimientoPrintSheet";

interface Props {
  open: boolean;
  onClose: () => void;
  vehiculo: Vehiculo | null;
  mantenimiento: VehiculoMantenimiento | null;
  asignacion?: AsignacionMantenimiento | null;
}

export function MantenimientoPrintModal({ open, onClose, vehiculo, mantenimiento, asignacion = null }: Props) {
  const listo = Boolean(vehiculo && mantenimiento);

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
      <MantenimientoPrintSheet
        vehiculo={vehiculo as Vehiculo}
        mantenimiento={mantenimiento as VehiculoMantenimiento}
        asignacion={asignacion}
        size="letter"
        orientation="portrait"
      />
    </div>,
    document.body,
  );
}
