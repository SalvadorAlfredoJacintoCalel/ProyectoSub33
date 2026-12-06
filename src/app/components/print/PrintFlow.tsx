import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { injectPrintPageRule, type PrintOrientation } from "./printFormat";

interface PrintFlowProps {
  orientation: PrintOrientation;
  renderSheet: (orientation: PrintOrientation) => ReactNode;
  disabled?: boolean;
  buttonVariant?: "outline" | "brand";
  label?: string;
}

/**
 * Botón Imprimir directo a hoja Carta, sin selector de tamaño ni modal de vista previa.
 * Inyecta la regla `@page` en el `<head>` y portaliza la hoja antes de `window.print()`.
 */
export function PrintFlow({
  orientation,
  renderSheet,
  disabled,
  buttonVariant = "outline",
  label = "Imprimir",
}: PrintFlowProps) {
  const [printing, setPrinting] = useState(false);

  useEffect(() => {
    if (!printing) return;
    injectPrintPageRule("letter", orientation);
    const timer = setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [printing, orientation]);

  return (
    <>
      {printing &&
        createPortal(<div className="print-sheet">{renderSheet(orientation)}</div>, document.body)}
      <Button variant={buttonVariant} onClick={() => setPrinting(true)} disabled={disabled}>
        <Printer className="size-4" /> {label}
      </Button>
    </>
  );
}
