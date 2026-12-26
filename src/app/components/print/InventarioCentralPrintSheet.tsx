import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { FirmaDirectivaBlock } from "./FirmaDirectivaBlock";
import type { FirmaOficial } from "./firmasOficiales";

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

function formatNumero(n: number): string {
  return (Number(n) || 0).toLocaleString("es-GT", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

const PRINT_CSS = `
  @page { size: A4 landscape; margin: 0 !important; }
  .ic-print-sheet {
    padding: 0.748in 0.709in;
    box-sizing: border-box;
    background: #fff;
    color: #000;
    font-family: "Times New Roman", "Liberation Serif", Times, serif;
  }
  .ic-print-sheet .ic-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font: 10pt "Times New Roman", "Liberation Serif", Times, serif;
  }
  .ic-print-sheet .ic-table col.c1 { width: 9.14%; }
  .ic-print-sheet .ic-table col.c2 { width: 11.27%; }
  .ic-print-sheet .ic-table col.c3 { width: 59.2%; }
  .ic-print-sheet .ic-table col.c4 { width: 20.4%; }
  .ic-print-sheet .ic-table th,
  .ic-print-sheet .ic-table td {
    border: 1px solid #000;
    padding: 6px 6px;
    vertical-align: middle;
    line-height: 1.2;
  }
  .ic-print-sheet .ic-table thead { display: table-header-group; }
  .ic-print-sheet .ic-table tr { break-inside: avoid; page-break-inside: avoid; }
  .ic-print-sheet .ic-table thead .t th {
    background: #ffff00;
    font-weight: 700;
    text-align: center;
    padding: 2px 4px;
    border: 2px solid #000;
    border-bottom-width: 1px;
  }
  .ic-print-sheet .ic-table thead .h th {
    background: #ffff00;
    font-weight: 700;
    text-align: center;
    padding: 2px 4px;
    border: 2px solid #000;
    border-top-width: 1px;
  }
  .ic-print-sheet .ic-table thead .h th.l { text-align: left; }
  .ic-print-sheet .ic-table td.sub,
  .ic-print-sheet .ic-table td.cod { text-align: center; }
  .ic-print-sheet .ic-table td.desc { text-align: left; }
  .ic-print-sheet .ic-table td.val {
    text-align: right;
    padding-right: 10px;
    white-space: nowrap;
  }
  .ic-print-sheet .ic-table tr.empty td {
    text-align: center;
    padding: 22px;
    color: #666;
  }
  .ic-print-sheet .ic-table tfoot {
    display: table-row-group;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .ic-print-sheet .ic-table tfoot td {
    border: 2px solid #000;
    font-weight: 700;
    text-align: center;
    padding: 2px 4px;
    white-space: nowrap;
    word-break: normal !important;
    overflow-wrap: normal !important;
  }
  .ic-print-sheet .ic-table tfoot td.y { background: #ffff00; }
  .ic-print-sheet .ic-table tfoot .tn {
    margin-left: 3.2em;
    white-space: nowrap;
  }
  .ic-print-sheet .ic-firmas {
    margin-top: 60pt;
    font: 12pt/1.25 Calibri, Carlito, "Segoe UI", Arial, sans-serif;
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
    <div className="print-sheet">
      <div className="ic-print-sheet">
        <table className="ic-table">
          <colgroup>
            <col className="c1" />
            <col className="c2" />
            <col className="c3" />
            <col className="c4" />
          </colgroup>
          <thead>
            <tr className="t">
              <th colSpan={4}>{titulo}</th>
            </tr>
            <tr className="h">
              <th>Sub.</th>
              <th>Codigo</th>
              <th className="l">Descripcion del activo</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className="empty">
                <td colSpan={4}>Sin activos registrados.</td>
              </tr>
            ) : (
              rows.map((r, i) => (
                <tr key={`${r.codigo}-${i}`}>
                  <td className="sub">{r.subestacion || "33"}</td>
                  <td className="cod">{r.codigo || "—"}</td>
                  <td className="desc">{r.descripcion}</td>
                  <td className="val">{formatQ(r.valor)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot>
            <tr>
              <td />
              <td />
              <td colSpan={2} className="y">
                <span>Total de Inventario ({anio})</span>
                <span className="tn">{formatNumero(total)}</span>
              </td>
            </tr>
          </tfoot>
        </table>

        <div className="ic-firmas">
          <FirmaDirectivaBlock firmas={firmas} />
        </div>
      </div>
    </div>,
    document.body
  );
}
