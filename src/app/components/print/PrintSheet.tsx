import type { CSSProperties } from "react";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { buildPageCss, type PrintOrientation, type PrintSize } from "./printFormat";
import type { FirmaOficial } from "./firmasOficiales";
import { FirmaDirectivaBlock } from "./FirmaDirectivaBlock";

export interface PrintSheetProps {
  titulo: string;
  filtros?: string;
  impresoPor: string;
  columnas: string[];
  filas: string[][];
  totalRegistros: number;
  size?: PrintSize;
  orientation?: PrintOrientation;
  firmas?: FirmaOficial[];
  showTotalRegistros?: boolean;
  footerText?: string;
}

const celda = (style?: CSSProperties): CSSProperties => ({
  border: "1px solid #333",
  textAlign: "center",
  verticalAlign: "middle",
  whiteSpace: "normal",
  wordBreak: "break-word",
  overflowWrap: "anywhere",
  ...style,
});

const celdaHeader = (): CSSProperties =>
  celda({ background: "#bfbfbf", fontWeight: 700, textTransform: "uppercase" });

function fechaImpresion(): string {
  return new Date().toLocaleString("es-GT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PrintSheet({
  titulo,
  filtros,
  impresoPor,
  columnas,
  filas,
  totalRegistros,
  size = "letter",
  orientation = "landscape",
  firmas,
  showTotalRegistros = true,
  footerText,
}: PrintSheetProps) {
  const cellPadding = "6px 7px";

  return (
    <>
      <style>{`
        .excel-table { border-collapse: collapse; width: 100%; font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 1.45; color: #000; table-layout: fixed; }
        .excel-table th, .excel-table td { border: 1px solid #333; padding: ${cellPadding}; vertical-align: middle; white-space: normal; word-break: break-word; overflow-wrap: anywhere; }
        .excel-table thead { display: table-header-group; }
        .excel-table tr { page-break-inside: avoid; break-inside: avoid; }
        .excel-table td, .excel-table th { page-break-inside: avoid; break-inside: avoid; }
        ${buildPageCss(size, orientation)}
      `}</style>

      <div
        style={{
          background: "#ffffff",
          color: "#000",
          fontFamily: "Arial, Helvetica, sans-serif",
          padding: "10mm 12mm",
          textAlign: "center",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
        }}
      >
        <header style={{ borderBottom: "3px solid #111", paddingBottom: "8px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <img src={logoIzquierdo} alt="Insignia" style={{ height: 62, width: 62, objectFit: "contain", background: "#fff" }} />
          <div style={{ flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: "17px", fontWeight: 800, letterSpacing: "0.03em" }}>SUBESTACIÓN 33</div>
            <div style={{ fontSize: "13px", fontWeight: 600, marginTop: "2px", color: "#333" }}>
              Bomberos Voluntarios · San Lucas Tolimán, Sololá
            </div>
          </div>
          <img src={logoDerecho} alt="Insignia" style={{ height: 62, width: 62, objectFit: "contain", background: "#fff" }} />
        </header>

        <h2 style={{ margin: "14px 0 0", fontSize: "17px", fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em" }}>{titulo}</h2>

        <div style={{ marginTop: "8px", fontSize: "12.5px", color: "#222" }}>
          {filtros ? <div><strong>Filtros:</strong> {filtros}</div> : null}
          {showTotalRegistros && (
            <div style={{ marginTop: filtros ? "2px" : 0 }}><strong>Total registros:</strong> {totalRegistros}</div>
          )}
          <div style={{ marginTop: filtros || showTotalRegistros ? "2px" : 0 }}><strong>Impreso por:</strong> {impresoPor} · <strong>Fecha de impresión:</strong> {fechaImpresion()}</div>
        </div>

        <table className="excel-table" style={{ marginTop: "10px" }}>
          <thead>
            <tr>
              {columnas.map((c) => (
                <th key={c} style={celdaHeader()}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila, i) => (
              <tr key={i}>
                {fila.map((val, j) => (
                  <td key={j} style={celda(j === 0 ? { fontWeight: 600 } : undefined)}>{val}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>

        {firmas && firmas.length > 0 && (
          <div style={{ marginTop: "16px", borderTop: "2px solid #111", paddingTop: "10px" }}>
            <FirmaDirectivaBlock firmas={firmas} />
          </div>
        )}

        <footer style={{ marginTop: "12px", borderTop: "1px solid #999", paddingTop: "6px", fontSize: "11px", color: "#444" }}>
          {footerText ?? `SUBESTACIÓN 33 · Documento generado desde el sistema · ${fechaImpresion()}`}
        </footer>
      </div>
    </>
  );
}
