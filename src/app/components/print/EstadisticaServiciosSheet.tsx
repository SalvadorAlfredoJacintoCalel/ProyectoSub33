import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { buildPageCss, type PrintOrientation, type PrintSize } from "./printFormat";
import type { FirmaOficial } from "./firmasOficiales";
import { FirmaDirectivaBlock } from "./FirmaDirectivaBlock";

const MESES_ABREV = ["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"];

function etiquetaMes(mes: EstadisticaMes, abreviar: boolean): string {
  if (!abreviar) return mes.label.toUpperCase();
  const idx = Number(mes.key.slice(5, 7)) - 1;
  return MESES_ABREV[idx] ?? mes.label.slice(0, 3).toUpperCase();
}

export interface EstadisticaMes {
  key: string;
  label: string;
}

export interface EstadisticaFila {
  numero: number;
  tipo: string;
  conteos: number[];
}

export interface EstadisticaServiciosSheetProps {
  anio: string;
  meses: EstadisticaMes[];
  filas: EstadisticaFila[];
  totales: number[];
  size?: PrintSize;
  orientation?: PrintOrientation;
  firmas?: FirmaOficial[];
}

/**
 * Estadística mensual oficial de emergencias atendidas por Tipo de Servicio.
 * Encabezado con insignias y una columna por mes del filtro seleccionado.
 */
export function EstadisticaServiciosSheet({
  anio,
  meses,
  filas,
  totales,
  size = "letter",
  orientation = "landscape",
  firmas,
}: EstadisticaServiciosSheetProps) {
  const abreviarMeses = meses.length > 4;
  const anchoMes = abreviarMeses ? 42 : 92;

  return (
    <>
      <style>{`
        .estadistica-servicios { border-collapse: collapse; width: 100%; table-layout: fixed; font-family: Arial, Helvetica, sans-serif; font-size: 12px; line-height: 1.4; color: #000; }
        .estadistica-servicios th, .estadistica-servicios td { border: 1px solid #333; padding: 3px 6px; vertical-align: middle; word-break: break-word; overflow-wrap: anywhere; }
        .estadistica-servicios thead { display: table-header-group; }
        .estadistica-servicios thead th { background-color: #e5e7eb !important; color: #111827 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .estadistica-servicios tr { page-break-inside: avoid; break-inside: avoid; }
        ${buildPageCss(size, orientation)}
      `}</style>

      <div
        style={{
          background: "#ffffff",
          color: "#000",
          fontFamily: "Arial, Helvetica, sans-serif",
          padding: "10mm 12mm",
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            borderBottom: "2px solid #111",
            paddingBottom: 8,
          }}
        >
          <img src={logoIzquierdo} alt="Insignia" style={{ height: 58, width: 58, objectFit: "contain" }} />
          <div style={{ flex: 1, textAlign: "center", lineHeight: 1.3 }}>
            <div style={{ fontSize: 15, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.02em" }}>
              Estadística de servicios atendidos año {anio},
            </div>
            <div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>
              Sub Estación 33 Bomberos Voluntarios San Lucas Tolimán.
            </div>
          </div>
          <img src={logoDerecho} alt="Insignia" style={{ height: 58, width: 58, objectFit: "contain" }} />
        </header>

        <table className="estadistica-servicios" style={{ marginTop: 10 }}>
          <thead>
            <tr>
              <th style={{ width: 40, backgroundColor: "#e5e7eb", color: "#111827", textTransform: "uppercase", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>No.</th>
              <th style={{ backgroundColor: "#e5e7eb", color: "#111827", textTransform: "uppercase", WebkitPrintColorAdjust: "exact", printColorAdjust: "exact" }}>Tipo de servicios</th>
              {meses.map((m) => (
                <th
                  key={m.key}
                  style={{
                    width: anchoMes,
                    backgroundColor: "#e5e7eb",
                    color: "#111827",
                    textTransform: "uppercase",
                    whiteSpace: abreviarMeses ? "nowrap" : "normal",
                    WebkitPrintColorAdjust: "exact",
                    printColorAdjust: "exact",
                  }}
                >
                  {etiquetaMes(m, abreviarMeses)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.map((fila) => (
              <tr key={fila.numero}>
                <td style={{ textAlign: "center", fontWeight: 600 }}>{fila.numero}</td>
                <td style={{ textAlign: "left" }}>{fila.tipo}</td>
                {fila.conteos.map((valor, i) => (
                  <td key={i} style={{ textAlign: "center" }}>
                    {valor}
                  </td>
                ))}
              </tr>
            ))}
            <tr style={{ color: "#b91c1c", fontWeight: 800 }}>
              <td colSpan={2} style={{ textAlign: "left", textTransform: "uppercase" }}>
                Total de servicios
              </td>
              {totales.map((valor, i) => (
                <td key={i} style={{ textAlign: "center" }}>
                  {valor}
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        {firmas && firmas.length > 0 && (
          <footer style={{ marginTop: "14px", borderTop: "2px solid #111", paddingTop: "10px" }}>
            <FirmaDirectivaBlock firmas={firmas} />
          </footer>
        )}
      </div>
    </>
  );
}
