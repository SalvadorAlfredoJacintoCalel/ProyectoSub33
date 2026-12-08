import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FirmaDirectivaBlock } from "@/app/components/print/FirmaDirectivaBlock";
import type { FirmaOficial } from "@/app/components/print/firmasOficiales";

export interface InventarioCentralPrintRow {
  subestacion: string;
  codigo: string;
  descripcion: string;
  valor: number;
}

function formatQ(n: number): string {
  return "Q. " + (Number(n) || 0).toLocaleString("es-GT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const PRINT_CSS = `
  @page { size: letter portrait; margin: 0; }
  @media screen {
    .ic-print-sheet { display: none; }
  }
  @media print {
    body > *:not(.ic-print-sheet) { display: none !important; }
    .ic-print-sheet { display: block; }
  }
  .ic-print-sheet {
    padding: 10mm 12mm;
    box-sizing: border-box;
    background: #fff;
    color: #000;
    font-family: Arial, Helvetica, sans-serif;
  }
  .ic-print-sheet .ic-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
  }
  .ic-print-sheet .ic-table th,
  .ic-print-sheet .ic-table td {
    border: 1px solid #000;
    padding: 5px 7px;
    font-size: 11px;
    vertical-align: middle;
  }
  .ic-print-sheet .ic-table thead { display: table-header-group; }
  .ic-print-sheet .ic-table tr { break-inside: avoid; page-break-inside: avoid; }
  .ic-print-sheet .ic-table thead th {
    background: #FFFF00;
    font-weight: 700;
    text-align: center;
    text-transform: uppercase;
  }
  .ic-print-sheet .ic-table .ic-title {
    font-size: 13px;
    letter-spacing: 0.04em;
    padding: 8px;
    text-transform: none;
  }
  .ic-print-sheet .ic-table .ic-sub { width: 10%; }
  .ic-print-sheet .ic-table .ic-code { width: 20%; }
  .ic-print-sheet .ic-table .ic-valor { width: 18%; }
  .ic-print-sheet .ic-table .ic-center { text-align: center; }
  .ic-print-sheet .ic-table .ic-right { text-align: right; white-space: nowrap; }
  .ic-print-sheet .ic-table tfoot td {
    background: #FFFF00;
    font-weight: 700;
  }
  .ic-print-sheet .ic-firmas {
    margin-top: 22px;
    break-inside: avoid;
    page-break-inside: avoid;
  }
`;

export function InventarioCentralPrintSheet({
  open,
  rows,
  firmas,
  titulo,
  anio,
  onClose,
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

  useEffect(() => {
    if (!open) return;
    const style = document.createElement("style");
    style.id = "ic-print-page-rule";
    style.textContent = PRINT_CSS;
    document.head.appendChild(style);

    const timer = window.setTimeout(() => window.print(), 120);
    const handleAfterPrint = () => onCloseRef.current();

    window.addEventListener("afterprint", handleAfterPrint);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("afterprint", handleAfterPrint);
      style.remove();
    };
  }, [open]);

  if (!open) return null;

  const total = rows.reduce((acc, r) => acc + (Number(r.valor) || 0), 0);

  return createPortal(
    <div className="ic-print-sheet">
      <table className="ic-table">
        <thead>
          <tr>
            <th colSpan={4} className="ic-title">{titulo}</th>
          </tr>
          <tr>
            <th className="ic-sub">Sub.</th>
            <th className="ic-code">Codigo</th>
            <th>Descripcion del activo</th>
            <th className="ic-valor">Valor</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={4} className="ic-center">Sin registros para el período seleccionado.</td>
            </tr>
          ) : (
            rows.map((r, i) => (
              <tr key={`${r.codigo}-${i}`}>
                <td className="ic-center">{r.subestacion || "33"}</td>
                <td>{r.codigo || "—"}</td>
                <td>{r.descripcion}</td>
                <td className="ic-right">{formatQ(r.valor)}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot>
          <tr>
            <td />
            <td />
            <td>Total de Inventario ({anio})</td>
            <td className="ic-right">{formatQ(total)}</td>
          </tr>
        </tfoot>
      </table>

      <div className="ic-firmas">
        <FirmaDirectivaBlock firmas={firmas} />
      </div>
    </div>,
    document.body
  );
}
