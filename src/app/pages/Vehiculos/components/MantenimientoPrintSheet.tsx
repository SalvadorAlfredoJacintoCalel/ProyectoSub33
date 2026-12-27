import type { CSSProperties, ReactNode } from "react";
import type { AsignacionMantenimiento, Vehiculo, VehiculoMantenimiento } from "@/types/vehiculos";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { buildPageCss, type PrintOrientation, type PrintSize } from "@/app/components/print/printFormat";
import { esTipoMantenimientoRapido } from "./vehiculoHelpers";

interface Props {
  vehiculo: Vehiculo;
  mantenimiento: VehiculoMantenimiento;
  asignacion?: AsignacionMantenimiento | null;
  size?: PrintSize;
  orientation?: PrintOrientation;
}

const texto = (value?: string | number | null) => (value === null || value === undefined || value === "" ? "—" : String(value));

const fecha = (value?: string | null) => {
  if (!value) return "—";
  const soloFecha = value.slice(0, 10);
  const parsed = new Date(`${soloFecha}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const fechaHora = (value?: string | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString("es-GT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const moneda = (value: number) =>
  new Intl.NumberFormat("es-GT", { style: "currency", currency: "GTQ", minimumFractionDigits: 2 }).format(value || 0);

const celda: CSSProperties = {
  border: "1px solid #8a8a8a",
  padding: "4px 6px",
  verticalAlign: "top",
};

const etiqueta: CSSProperties = {
  ...celda,
  background: "#efefef",
  fontWeight: 700,
  width: "24%",
};

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: "9px", breakInside: "avoid", pageBreakInside: "avoid" }}>
      <h3
        style={{
          margin: "0 0 4px",
          borderBottom: "2px solid #222",
          paddingBottom: "2px",
          fontSize: "10.5px",
          textTransform: "uppercase",
          letterSpacing: "0.04em",
          breakAfter: "avoid",
          pageBreakAfter: "avoid",
        }}
      >
        {titulo}
      </h3>
      {children}
    </section>
  );
}

export function MantenimientoPrintSheet({
  vehiculo,
  mantenimiento,
  asignacion = null,
  size = "letter",
  orientation = "portrait",
}: Props) {
  const revisionTecnica: Array<[string, string | null | undefined]> = [
    ["Pedal de clutch", mantenimiento.pedalesClutch],
    ["Pedal de frenos", mantenimiento.pedalesFrenos],
    ["Pedal de acelerador", mantenimiento.pedalesAcelerador],
    ["Aceite de motor", mantenimiento.aceiteMotor],
    ["Nivel de refrigerante", mantenimiento.nivelRefrigerante],
    ["Volante / Sistema de dirección", mantenimiento.sistemaDireccion],
    ["Torreta de luces", mantenimiento.torretaLuces],
    ["Sirena / bocina", mantenimiento.sirenaBocina],
    ["Espejo izquierdo", mantenimiento.espejoIzquierdo],
    ["Espejo derecho", mantenimiento.espejoDerecho],
    ["Calavera izquierda", mantenimiento.calaveraIzquierda],
    ["Calavera derecha", mantenimiento.calaveraDerecha],
    ["Faro izquierdo", mantenimiento.faroIzquierdo],
    ["Faro derecho", mantenimiento.faroDerecho],
  ];

  const unidad = vehiculo.noUnidad ? `Unidad ${vehiculo.noUnidad}` : texto(vehiculo.codigo);
  const pilotoRegistro = texto(mantenimiento.pilotoPermanente || mantenimiento.pilotoVoluntario || asignacion?.pilotoNombre);
  const esRapido = esTipoMantenimientoRapido(mantenimiento.tipo, asignacion?.mantenimientoTipo, asignacion?.tipoServicio);

  if (esRapido) {
    const aceptacion = asignacion
      ? asignacion.aceptada
        ? `Aceptada${asignacion.aceptadaEn ? ` el ${fechaHora(asignacion.aceptadaEn)}` : ""}`
        : "No aceptada"
      : "—";

    return (
      <>
        <style>{`
          .mant-print table { width: 100%; border-collapse: collapse; table-layout: fixed; }
          .mant-print tr, .mant-print td, .mant-print th { break-inside: avoid; page-break-inside: avoid; }
          .mant-print td, .mant-print th { word-break: break-word; overflow-wrap: anywhere; }
          ${buildPageCss(size, orientation)}
        `}</style>
        <div
          className="mant-print"
          style={{
            background: "#ffffff",
            color: "#111111",
            padding: "10mm 12mm",
            fontFamily: "Arial, Helvetica, sans-serif",
            fontSize: "10px",
            lineHeight: 1.3,
            width: "100%",
            maxWidth: "100%",
            boxSizing: "border-box",
          }}
        >
          <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "3px solid #111", paddingBottom: "6px" }}>
            <img src={logoIzquierdo} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
            <div style={{ flex: 1, textAlign: "center" }}>
              <div style={{ fontSize: "15px", fontWeight: 800, letterSpacing: "0.02em" }}>33ª Compañía de Bomberos Voluntarios</div>
              <div style={{ fontSize: "12px", fontWeight: 700, marginTop: "2px" }}>Registro de mantenimiento rápido</div>
            </div>
            <img src={logoDerecho} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
          </header>

          <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "10px", marginTop: "4px" }}>
            <span><strong>Hoja No.</strong> M-{String(mantenimiento.mantenimientoId).padStart(4, "0")}</span>
            <span><strong>Estado:</strong> {mantenimiento.estado}</span>
            <span><strong>Impreso:</strong> {new Date().toLocaleString("es-GT")}</span>
          </div>

          {asignacion && (
            <Bloque titulo="1. Tarea asignada">
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  <tr>
                    <td style={etiqueta}>Unidad</td>
                    <td style={celda}>{texto(asignacion.unidad || unidad)}</td>
                    <td style={etiqueta}>Piloto asignado</td>
                    <td style={celda}>{texto(asignacion.pilotoNombre)}</td>
                  </tr>
                  <tr>
                    <td style={etiqueta}>Tipo de servicio</td>
                    <td style={celda}>{texto(asignacion.tipoServicio)}</td>
                    <td style={etiqueta}>Fecha programada</td>
                    <td style={celda}>{fecha(asignacion.fechaProgramada)}</td>
                  </tr>
                  <tr>
                    <td style={etiqueta}>Estado de aceptación</td>
                    <td style={celda}>{aceptacion}</td>
                    <td style={etiqueta}>Estado final</td>
                    <td style={celda}>{texto(asignacion.estado)}</td>
                  </tr>
                  <tr>
                    <td style={etiqueta}>Instrucciones / Observaciones</td>
                    <td style={celda} colSpan={3}>{texto(asignacion.observaciones)}</td>
                  </tr>
                </tbody>
              </table>
            </Bloque>
          )}

          <Bloque titulo={`${asignacion ? "2" : "1"}. Registro rápido realizado`}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <td style={etiqueta}>Fecha</td>
                  <td style={celda}>{fecha(mantenimiento.fechaIngreso)}</td>
                  <td style={etiqueta}>Costo</td>
                  <td style={celda}>{moneda(mantenimiento.costo)}</td>
                </tr>
                {mantenimiento.kilometraje != null && (
                  <tr>
                    <td style={etiqueta}>Kilometraje</td>
                    <td style={celda}>{mantenimiento.kilometraje.toLocaleString("es-GT")} km</td>
                    <td style={etiqueta}>Piloto que registró</td>
                    <td style={celda}>{pilotoRegistro}</td>
                  </tr>
                )}
                {mantenimiento.kilometraje == null && (
                  <tr>
                    <td style={etiqueta}>Piloto que registró</td>
                    <td style={celda} colSpan={3}>{pilotoRegistro}</td>
                  </tr>
                )}
                <tr>
                  <td style={etiqueta}>Descripción</td>
                  <td style={celda} colSpan={3}>{texto(mantenimiento.descripcion)}</td>
                </tr>
              </tbody>
            </table>
          </Bloque>

          <footer style={{ marginTop: "10px", borderTop: "1px solid #999", paddingTop: "4px", fontSize: "9px", color: "#444", textAlign: "center" }}>
            33ª Compañía de Bomberos Voluntarios · Documento de control interno · Hoja M-{String(mantenimiento.mantenimientoId).padStart(4, "0")}
          </footer>
        </div>
      </>
    );
  }

  return (
    <>
      <style>{`
        .mant-print table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .mant-print tr, .mant-print td, .mant-print th { break-inside: avoid; page-break-inside: avoid; }
        .mant-print td, .mant-print th { word-break: break-word; overflow-wrap: anywhere; }
        ${buildPageCss(size, orientation)}
      `}</style>
      <div
        className="mant-print"
        style={{
          background: "#ffffff",
          color: "#111111",
          padding: "10mm 12mm",
          fontFamily: "Arial, Helvetica, sans-serif",
          fontSize: "10px",
          lineHeight: 1.3,
          width: "100%",
          maxWidth: "100%",
          boxSizing: "border-box",
        }}
      >
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: "3px solid #111", paddingBottom: "6px" }}>
        <img src={logoIzquierdo} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
        <div style={{ flex: 1, textAlign: "center" }}>
          <div style={{ fontSize: "15px", fontWeight: 800, letterSpacing: "0.02em" }}>33ª Compañía de Bomberos Voluntarios</div>
          <div style={{ fontSize: "12px", fontWeight: 700, marginTop: "2px" }}>Hoja de control y reporte de mantenimiento</div>
        </div>
        <img src={logoDerecho} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
      </header>

      <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "10px", marginTop: "4px" }}>
        <span><strong>Hoja No.</strong> M-{String(mantenimiento.mantenimientoId).padStart(4, "0")}</span>
        <span><strong>Estado:</strong> {mantenimiento.estado}</span>
        <span><strong>Impreso:</strong> {new Date().toLocaleString("es-GT")}</span>
      </div>

      <Bloque titulo="1. Identificación del vehículo y del servicio">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <tbody>
            <tr>
              <td style={etiqueta}>Unidad</td>
              <td style={celda}>{unidad}</td>
              <td style={etiqueta}>Fecha de ingreso</td>
              <td style={celda}>{fecha(mantenimiento.fechaIngreso)}</td>
            </tr>
            <tr>
              <td style={etiqueta}>Fecha de retorno</td>
              <td style={celda}>{fecha(mantenimiento.fechaRetorno)}</td>
              <td style={etiqueta}>Tipo de mantenimiento</td>
              <td style={celda}>{texto(mantenimiento.tipo)}</td>
            </tr>
            <tr>
              <td style={etiqueta}>Taller</td>
              <td style={celda}>{texto(mantenimiento.tallerNombre)}</td>
              <td style={etiqueta}>Kilometraje actual</td>
              <td style={celda}>{mantenimiento.kilometraje != null ? `${mantenimiento.kilometraje.toLocaleString("es-GT")} km` : "—"}</td>
            </tr>
            <tr>
              <td style={etiqueta}>Costo</td>
              <td style={celda}>{moneda(mantenimiento.costo)}</td>
              <td style={etiqueta}>Kilometraje próximo servicio</td>
              <td style={celda}>{mantenimiento.kilometrajeProximoServicio != null ? `${mantenimiento.kilometrajeProximoServicio.toLocaleString("es-GT")} km` : "—"}</td>
            </tr>
            <tr>
              <td style={etiqueta}>Fecha siguiente mantenimiento</td>
              <td style={celda}>{fecha(mantenimiento.fechaSiguienteMantenimiento)}</td>
              <td style={etiqueta}>Tipo de aceite</td>
              <td style={celda}>{texto(mantenimiento.tipoAceite)}</td>
            </tr>
            <tr>
              <td style={etiqueta}>Piloto</td>
              <td style={celda}>{texto(mantenimiento.pilotoPermanente || mantenimiento.pilotoVoluntario)}</td>
              <td style={etiqueta}>Horarios de envío / retorno</td>
              <td style={celda}>{texto(mantenimiento.horarioTurno)}</td>
            </tr>
          </tbody>
        </table>
      </Bloque>

      <Bloque titulo="2. Revisión técnica">
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ ...etiqueta, width: "30%" }}>Componente</th>
              <th style={{ ...etiqueta, width: "70%" }}>Hallazgos / trabajos realizados</th>
            </tr>
          </thead>
          <tbody>
            {revisionTecnica.map(([label, value]) => (
              <tr key={label}>
                <td style={etiqueta}>{label}</td>
                <td style={celda}>{texto(value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Bloque>

      <Bloque titulo="3. Observaciones">
        <div style={{ ...celda, minHeight: "26px" }}>{texto(mantenimiento.descripcion)}</div>
      </Bloque>

      <Bloque titulo="4. Recomendaciones">
        <div style={{ ...celda, minHeight: "26px" }}>{texto(mantenimiento.recomendaciones)}</div>
      </Bloque>

      <footer style={{ marginTop: "10px", borderTop: "1px solid #999", paddingTop: "4px", fontSize: "9px", color: "#444", textAlign: "center" }}>
        33ª Compañía de Bomberos Voluntarios · Documento de control interno · Hoja M-{String(mantenimiento.mantenimientoId).padStart(4, "0")}
      </footer>
      </div>
    </>
  );
}
