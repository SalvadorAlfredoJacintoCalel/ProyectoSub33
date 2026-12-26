import type { CSSProperties } from "react";
import type { ReporteCupones } from "@/types/vehiculos";
import type { FirmaOficial } from "@/app/components/print/firmasOficiales";
import { FirmaDirectivaBlock } from "@/app/components/print/FirmaDirectivaBlock";

const MESES = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];

/**
 * Anchos en PORCENTAJE (suman 100%). Así la tabla se adapta a cualquier papel
 * (Carta, A4, Oficio) en lugar de depender de píxeles fijos que se comprimen
 * sin controlar el texto. Cada ancho está dimensionado según su contenido:
 * las columnas de texto (responsable, gasolinera) son las más anchas y las
 * numéricas llevan solo lo que necesita su cifra más larga.
 */
const COLUMNAS: { key: string; width: string }[] = [
  { key: "fecha", width: "5.92%" },
  { key: "responsable", width: "10.60%" },
  { key: "firma", width: "4.90%" },
  { key: "kilometraje", width: "7.40%" },
  { key: "placas", width: "4.69%" },
  { key: "tipoUnidad", width: "6.33%" },
  { key: "galonaje", width: "6.60%" },
  { key: "comision", width: "6.90%" },
  { key: "gasolinera", width: "10.90%" },
  { key: "del", width: "5.51%" },
  { key: "al", width: "5.51%" },
  { key: "total", width: "5.20%" },
  { key: "valor", width: "5.92%" },
  { key: "haber", width: "6.62%" },
  { key: "saldo", width: "7.00%" },
];

const money = (n?: number | null) =>
  (Number(n ?? 0)).toLocaleString("es-GT", {
    style: "currency",
    currency: "GTQ",
    minimumFractionDigits: 2,
  });

function fechaCorta(v?: string | null): string {
  if (!v) return "";
  const iso = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return v;
}

function siguiente(mes: number, anio: number): { mesNombre: string; anio: number } {
  const nextMes = mes === 12 ? 1 : mes + 1;
  const nextAnio = mes === 12 ? anio + 1 : anio;
  return { mesNombre: MESES[nextMes - 1] ?? "", anio: nextAnio };
}

/**
 * Celda base: el texto AJUSTA (varias líneas) y solo corta una palabra como
 * último recurso. Antes todas las celdas eran `nowrap`, por eso el texto
 * largo se salía de su espacio y se encimaba con la columna vecina.
 */
const celda = (style?: CSSProperties): CSSProperties => ({
  border: "1px solid #333",
  padding: "3px",
  textAlign: "center",
  verticalAlign: "middle",
  whiteSpace: "normal",
  wordBreak: "normal",
  overflowWrap: "break-word",
  lineHeight: 1.2,
  ...style,
});

/** Para datos que NUNCA deben partirse: fechas, cifras, placas, montos. */
const NOWRAP: CSSProperties = { whiteSpace: "nowrap" };

/** Para columnas de texto libre (nombres): alineado a la izquierda con respiro. */
const TEXTO: CSSProperties = { textAlign: "left", paddingLeft: 5, paddingRight: 3 };

const celdaHeader = (style?: CSSProperties): CSSProperties =>
  celda({ background: "#bfbfbf", fontWeight: 700, textTransform: "uppercase", fontSize: 9, ...style });

const celdaSubHeader = (style?: CSSProperties): CSSProperties =>
  celda({ background: "#d9d9d9", fontWeight: 700, textTransform: "uppercase", fontSize: 9, ...style });

export function ReporteCuponesPrintSheet({ reporte, firmas }: { reporte: ReporteCupones; firmas?: FirmaOficial[] }) {
  const { encabezado, detalle, totales } = reporte;
  const mesNombre = (encabezado.mesNombre || "").toUpperCase();
  const sig = siguiente(encabezado.mes, encabezado.anio);

  return (
    <>
      <style>{`
        .excel-table {
          border-collapse: collapse;
          width: 100%;
          table-layout: fixed;
          font-family: Arial, Helvetica, sans-serif;
          font-size: 10px;
          color: #000;
        }
        .excel-table th, .excel-table td {
          border: 1px solid #333;
          padding: 3px;
          text-align: center;
          vertical-align: middle;
          line-height: 1.2;
        }
        /* print.css global fuerza "overflow-wrap: anywhere" (parte palabras en cualquier letra).
           Aquí se limita a partir solo si una palabra no cabe en toda la celda. */
        .print-sheet .excel-table th,
        .print-sheet .excel-table td {
          word-break: normal !important;
          overflow-wrap: break-word !important;
        }
        .excel-table thead { display: table-header-group; }
        .excel-table tr { break-inside: avoid; page-break-inside: avoid; }
        @media print {
          @page { size: landscape; margin: 8mm; }
        }
      `}</style>

      <table className="excel-table">
        <colgroup>
          {COLUMNAS.map((c) => (
            <col key={c.key} style={{ width: c.width }} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <td colSpan={15} style={celda({ background: "#fff", fontWeight: 700, fontSize: 11, textAlign: "center", letterSpacing: "2px", padding: "4px 3px" })}>
              MES {mesNombre} DE {encabezado.anio}
            </td>
          </tr>
          <tr>
            <th rowSpan={2} style={celdaHeader()}>FECHA</th>
            <th rowSpan={2} style={celdaHeader()}>NOMBRE DEL RESPONSABLE</th>
            <th rowSpan={2} style={celdaHeader()}>FIRMA</th>
            <th colSpan={4} style={celdaHeader()}>DATOS DEL VEHICULO</th>
            <th rowSpan={2} style={celdaHeader()}>COMISION REALIZADA</th>
            <th rowSpan={2} style={celdaHeader()}>NOMBRE DE GASOLINERA</th>
            <th colSpan={2} style={celdaHeader()}>DATOS DE CUPONES</th>
            <th rowSpan={2} style={celdaHeader()}>TOTAL CUPONES</th>
            <th rowSpan={2} style={celdaHeader()}>VALOR DE CUPON</th>
            <th rowSpan={2} style={celdaHeader()}>HABER</th>
            <th rowSpan={2} style={celdaHeader()}>SALDO</th>
          </tr>
          <tr>
            <th style={celdaSubHeader()}>KILOMETRAJE</th>
            <th style={celdaSubHeader()}>PLACAS</th>
            <th style={celdaSubHeader()}>TIPO DE UNIDAD</th>
            <th style={celdaSubHeader()}>GALONAJE</th>
            <th style={celdaSubHeader()}>DEL No.</th>
            <th style={celdaSubHeader()}>AL No.</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={9} style={celda({ background: "#d9d9d9", fontWeight: 700, textAlign: "center" })}>
              SE RECIBIERON CUPONES
            </td>
            <td style={celda({ background: "#fff", fontWeight: 700, ...NOWRAP })}>{encabezado.cuponInicialDel ?? ""}</td>
            <td style={celda({ background: "#fff", fontWeight: 700, ...NOWRAP })}>{encabezado.cuponInicialAl ?? ""}</td>
            <td style={celda({ background: "#fff", fontWeight: 700, ...NOWRAP })}>{encabezado.totalRecibidos}</td>
            <td style={celda({ background: "#fff" })} />
            <td style={celda({ background: "#d9d9d9", textAlign: "right", ...NOWRAP })}>{money(encabezado.valorCuponDefault)}</td>
            <td style={celda({ textAlign: "right", ...NOWRAP })}>{money(encabezado.haberInicial)}</td>
          </tr>

          {detalle.map((c) => (
            <tr key={c.registroId}>
              <td style={celda(NOWRAP)}>{fechaCorta(c.fecha)}</td>
              <td style={celda(TEXTO)}>{c.responsable}</td>
              <td style={celda()}>
                {c.firmaBase64 ? (
                  <img
                    src={c.firmaBase64}
                    alt={`Firma de ${c.responsable}`}
                    style={{ maxHeight: "9mm", maxWidth: "100%", objectFit: "contain" }}
                  />
                ) : (
                  ""
                )}
              </td>
              <td style={celda(NOWRAP)}>{c.kilometraje ?? "No marca"}</td>
              <td style={celda(NOWRAP)}>{c.placas ?? ""}</td>
              <td style={celda()}>{c.tipoUnidad ?? "Ambulancia"}</td>
              <td style={celda(NOWRAP)}>{c.galonaje != null ? c.galonaje.toFixed(2) : ""}</td>
              <td style={celda(NOWRAP)}>{c.comisionNo ?? ""}</td>
              <td style={celda(TEXTO)}>{c.gasolineraNombre ?? ""}</td>
              <td style={celda({ fontWeight: 700, ...NOWRAP })}>{c.cuponDel}</td>
              <td style={celda({ fontWeight: 700, ...NOWRAP })}>{c.cuponAl}</td>
              <td style={celda({ fontWeight: 700, ...NOWRAP })}>{c.totalCupones}</td>
              <td style={celda({ fontWeight: 700, ...NOWRAP })}>{money(c.valorCupon)}</td>
              <td style={celda({ textAlign: "right", ...NOWRAP })}>{money(c.haber)}</td>
              <td style={celda({ textAlign: "right", ...NOWRAP })}>{money(c.saldo)}</td>
            </tr>
          ))}

          <tr><td colSpan={15} style={celda({ height: 14 })} /></tr>
          <tr><td colSpan={15} style={celda({ height: 14 })} /></tr>
          <tr><td colSpan={15} style={celda({ height: 14 })} /></tr>

          <tr>
            <td colSpan={11} style={celda({ textAlign: "right", fontWeight: 700, textTransform: "uppercase", paddingRight: 5 })}>
              TOTAL GASTADOS EN EL MES DE {mesNombre} {encabezado.anio}
            </td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{totales.totalGastados}</td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{money(encabezado.valorCuponDefault)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(totales.totalHaber)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(totales.saldoFinal)}</td>
          </tr>
          <tr>
            <td colSpan={11} style={celda({ textAlign: "right", fontWeight: 700, textTransform: "uppercase", paddingRight: 5 })}>
              TOTAL EN SALDOS PARA MES DE {sig.mesNombre} DE {sig.anio}
            </td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{totales.cuponesRestantes}</td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{money(encabezado.valorCuponDefault)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(0)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(totales.saldoParaSiguienteMes)}</td>
          </tr>
          <tr>
            <td colSpan={11} style={celda({ textAlign: "right", fontWeight: 700, textTransform: "uppercase", paddingRight: 5 })}>
              VAN PARA EL MES DE {sig.mesNombre} DE {sig.anio}
            </td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{totales.cuponesRestantes}</td>
            <td style={celda({ fontWeight: 700, ...NOWRAP })}>{money(encabezado.valorCuponDefault)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(0)}</td>
            <td style={celda({ textAlign: "right", fontWeight: 700, ...NOWRAP })}>{money(totales.saldoParaSiguienteMes)}</td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: "12mm" }}>
        <FirmaDirectivaBlock firmas={firmas ?? []} />
      </div>
    </>
  );
}
