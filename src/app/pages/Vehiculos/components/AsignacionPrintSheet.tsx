import type { CSSProperties, ReactNode } from "react";
import type { AsignacionMantenimiento } from "@/types/vehiculos";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { buildPageCss, type PrintOrientation, type PrintSize } from "@/app/components/print/printFormat";
import { esTipoMantenimientoRapido } from "./vehiculoHelpers";

interface Props {
  asignacion: AsignacionMantenimiento;
  size?: PrintSize;
  orientation?: PrintOrientation;
}

const texto = (value?: string | number | null) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

const fecha = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const fechaHora = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("es-GT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const moneda = (value?: number | null) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("es-GT", { style: "currency", currency: "GTQ" }).format(value);

const celda: CSSProperties = {
  border: "1px solid #8a8a8a",
  padding: "4px 6px",
  verticalAlign: "top",
};

const etiqueta: CSSProperties = {
  ...celda,
  background: "#efefef",
  fontWeight: 700,
  width: "28%",
};

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: "10px", breakInside: "avoid", pageBreakInside: "avoid" }}>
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

function Par({ label, value }: { label: string; value: string }) {
  return (
    <tr>
      <td style={etiqueta}>{label}</td>
      <td style={celda}>{value}</td>
    </tr>
  );
}

export function AsignacionPrintSheet({
  asignacion,
  size = "letter",
  orientation = "portrait",
}: Props) {
  const realizado = asignacion.estado === "Realizado";
  const noRealizado = asignacion.estado === "No lo realizó";
  const esRapido = esTipoMantenimientoRapido(
    asignacion.tipoServicio,
    asignacion.mantenimientoTipo,
    asignacion.mantenimientoEstado,
  );

  return (
    <>
      <style>{`
        .asig-print table { width: 100%; border-collapse: collapse; table-layout: fixed; }
        .asig-print tr, .asig-print td, .asig-print th { break-inside: avoid; page-break-inside: avoid; }
        .asig-print td, .asig-print th { word-break: break-word; overflow-wrap: anywhere; }
        ${buildPageCss(size, orientation)}
      `}</style>
      <div
        className="asig-print"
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
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderBottom: "3px solid #111",
            paddingBottom: "6px",
          }}
        >
          <img src={logoIzquierdo} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
          <div style={{ flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: "15px", fontWeight: 800, letterSpacing: "0.02em" }}>33ª Compañía de Bomberos Voluntarios</div>
            <div style={{ fontSize: "12px", fontWeight: 700, marginTop: "2px" }}>Control interno de tarea asignada</div>
          </div>
          <img src={logoDerecho} alt="Insignia" style={{ height: 50, width: 50, objectFit: "contain", background: "#fff" }} />
        </header>

        <div style={{ display: "flex", justifyContent: "space-between", gap: "12px", fontSize: "10px", marginTop: "4px" }}>
          <span><strong>Asignación No.</strong> A-{String(asignacion.asignacionId).padStart(4, "0")}</span>
          <span><strong>Estado final:</strong> {asignacion.estado}</span>
          <span><strong>Impreso:</strong> {new Date().toLocaleString("es-GT")}</span>
        </div>

        <Bloque titulo="1. Datos de la tarea asignada">
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              <Par label="Unidad" value={texto(asignacion.unidad)} />
              <Par label="Piloto asignado" value={texto(asignacion.pilotoNombre)} />
              <Par label="Tipo de servicio encargado" value={texto(asignacion.tipoServicio)} />
              <Par label="Fecha programada" value={fecha(asignacion.fechaProgramada)} />
              <Par label="Instrucciones / Observaciones" value={texto(asignacion.observaciones)} />
              <Par
                label="Estado de aceptación"
                value={asignacion.aceptada ? `Aceptada el ${fechaHora(asignacion.aceptadaEn)}` : "No aceptada"}
              />
              <Par label="Estado final" value={asignacion.estado} />
            </tbody>
          </table>
        </Bloque>

        {realizado ? (
          esRapido ? (
            <Bloque titulo="2. Registro rápido realizado">
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <tbody>
                  <Par label="Fecha" value={fecha(asignacion.mantenimientoFechaIngreso)} />
                  {asignacion.mantenimientoKilometraje != null && (
                    <Par
                      label="Kilometraje"
                      value={`${asignacion.mantenimientoKilometraje.toLocaleString("es-GT")} km`}
                    />
                  )}
                  <Par label="Costo" value={moneda(asignacion.mantenimientoCosto)} />
                  <Par label="Descripción" value={texto(asignacion.mantenimientoDescripcion)} />
                  <Par
                    label="Piloto que registró"
                    value={texto(asignacion.mantenimientoPilotoVoluntario || asignacion.mantenimientoPilotoPermanente)}
                  />
                </tbody>
              </table>
            </Bloque>
          ) : (
          <Bloque titulo="2. Registro de mantenimiento realizado">
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <Par label="Fecha de ingreso" value={fecha(asignacion.mantenimientoFechaIngreso)} />
                <Par label="Fecha de retorno" value={fecha(asignacion.mantenimientoFechaRetorno)} />
                <Par label="Taller" value={texto(asignacion.mantenimientoTallerNombre)} />
                <Par
                  label="Kilometraje registrado"
                  value={asignacion.mantenimientoKilometraje != null ? `${asignacion.mantenimientoKilometraje.toLocaleString("es-GT")} km` : "—"}
                />
                <Par
                  label="Próximo servicio"
                  value={asignacion.mantenimientoKilometrajeProximoServicio != null ? `${asignacion.mantenimientoKilometrajeProximoServicio.toLocaleString("es-GT")} km` : "—"}
                />
                <Par label="Fecha siguiente mantenimiento" value={fecha(asignacion.mantenimientoFechaSiguiente)} />
                <Par label="Tipo de aceite" value={texto(asignacion.mantenimientoTipoAceite)} />
                <Par label="Costo" value={moneda(asignacion.mantenimientoCosto)} />
                <Par label="Observaciones" value={texto(asignacion.mantenimientoDescripcion)} />
                <Par label="Recomendaciones" value={texto(asignacion.mantenimientoRecomendaciones)} />
                <Par label="Horarios de envío / retorno" value={texto(asignacion.mantenimientoHorarioTurno)} />
                <Par label="Piloto que registró" value={texto(asignacion.mantenimientoPilotoPermanente || asignacion.mantenimientoPilotoVoluntario)} />
              </tbody>
            </table>
          </Bloque>
          )
        ) : (
          <Bloque titulo="2. Estado de la tarea">
            <div style={{ ...celda, minHeight: "40px", border: "2px solid #a6000c" }}>
              <p style={{ margin: 0, fontWeight: 700 }}>
                {noRealizado ? "Tarea asignada no realizada" : "Tarea pendiente de completar"}
              </p>
              <p style={{ margin: "4px 0 0" }}>
                Servicio encargado: {texto(asignacion.tipoServicio)}
                {asignacion.observaciones ? ` — ${asignacion.observaciones}` : ""}
              </p>
              <p style={{ margin: "2px 0 0" }}>
                Fecha programada: {fecha(asignacion.fechaProgramada)}{noRealizado ? " (incumplida)" : ""}
              </p>
              <p style={{ margin: "2px 0 0" }}>
                {asignacion.aceptada ? "El piloto sí aceptó la tarea." : "El piloto aún no aceptó la tarea."}
              </p>
            </div>
          </Bloque>
        )}

        <footer
          style={{
            marginTop: "10px",
            borderTop: "1px solid #999",
            paddingTop: "4px",
            fontSize: "9px",
            color: "#444",
            textAlign: "center",
          }}
        >
          Subestación 33, San Lucas Tolimán - Sololá
        </footer>
      </div>
    </>
  );
}
