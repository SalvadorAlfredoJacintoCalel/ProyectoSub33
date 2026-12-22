import type { CSSProperties } from "react";
import logoIzquierdo from "@/imports/image-1.png";
import logoDerecho from "@/imports/image-2.png";
import { buildPageCss } from "@/app/components/print/printFormat";
import type { Acta } from "@/services/actasService";

interface Props {
  acta: Acta;
}

const AZUL = "#14284b";
const ROJO = "#b3261e";

const texto = (value?: string | number | null) =>
  value === null || value === undefined || value === "" ? "—" : String(value);

const fecha = (value?: string | null) => {
  if (!value) return "—";
  const d = new Date(value.length <= 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const normalizar = (value?: string | null) => (value ?? "").trim().toLowerCase();

const parrafo: CSSProperties = {
  margin: "0 0 9px",
  textAlign: "justify",
  fontSize: "11.5px",
  lineHeight: 1.65,
};

export function ActaPrintSheet({ acta }: Props) {
  const origen = normalizar(acta.asignacionTipo);
  const esMantenimiento = origen.startsWith("mantenimiento");
  const esEmergencia = origen.startsWith("servicio") || origen.includes("emergencia");
  const esAtraso = acta.tipoOrigen === "Atraso_Asignacion";
  const esIncumplida = acta.tipoOrigen === "Asignacion_Incumplida";
  const dias = acta.diasAtraso ?? 0;
  const motivo = (acta.motivoTardanza ?? "").trim();
  const nombre = texto(acta.nombreInvolucrado);
  const cargo = (acta.cargoGrado ?? "").trim();
  const unidad = texto(acta.unidadCodigo);
  const orden = acta.asignacionId != null ? `No. ${acta.asignacionId}` : "s/n";
  const fechaProg = fecha(acta.fechaProgramada);
  const fechaActa = fecha(acta.fecha);
  const generado = new Date().toLocaleString("es-GT");
  const descripcion = (acta.descripcion ?? "").trim();

  const identificacion = `Que el elemento ${nombre}${cargo ? `, con cargo/grado ${cargo},` : ""} adscrito a la 33ª Compañía de Bomberos Voluntarios — Subestación 33, es el sujeto involucrado en los hechos que se hacen constar en la presente acta.`;

  const segundo = esMantenimiento
    ? `Que el elemento antes identificado tenía asignada la orden de MANTENIMIENTO ${orden}, correspondiente a la unidad ${unidad}, programada para el ${fechaProg}.`
    : esEmergencia
      ? `Que el elemento antes identificado tenía asignado el SERVICIO DE EMERGENCIA ${orden}, correspondiente a la unidad ${unidad}, programado para el ${fechaProg}.`
      : `Que el elemento antes identificado se encuentra relacionado con los hechos que se describen en el cuerpo de la presente acta.`;

  const situacion = esAtraso
    ? `dicha asignación fue cumplida y registrada con un atraso de ${dias} día(s) respecto de la fecha programada`
    : esIncumplida
      ? `a la fecha, dicha asignación no ha sido cumplida, acumulando un atraso de ${dias} día(s)`
      : "";
  const introduccionTercero = esMantenimiento
    ? "Que en relación con la orden de mantenimiento antes identificada"
    : esEmergencia
      ? "Que en relación con el servicio de emergencia antes identificado"
      : "Que en relación con los hechos";
  const tercero = `${introduccionTercero}, ${situacion ? `${situacion}. ` : ""}${descripcion} En cuanto al motivo de la tardanza, ${motivo ? `el asignado manifestó: ${motivo}.` : "no fue especificado por el asignado."}`
    .replace(/\s+/g, " ")
    .trim();

  const cuarto = `Que la presente acta se levanta para dejar constancia formal de los hechos descritos, a fin de que la Jefatura de la Subestación 33 adopte las medidas administrativas que correspondan conforme a las normas internas de la institución.${acta.resolucion ? ` Asimismo, se deja constancia de la siguiente resolución u observación: ${acta.resolucion.trim()}.` : ""}`;

  const quinto = `Que se extiende la presente en la Subestación 33, San Lucas Tolimán, Sololá, el ${fechaActa}, para los efectos legales a que haya lugar.`;

  return (
    <>
      <style>{`
        .acta-print p { orphans: 3; widows: 3; }
        ${buildPageCss("letter", "portrait")}
      `}</style>
      <div
        className="acta-print"
        style={{
          background: "#ffffff",
          color: "#111111",
          width: "100%",
          maxWidth: "8.5in",
          margin: "0 auto",
          padding: "12mm 14mm",
          fontFamily: "Georgia, 'Times New Roman', serif",
          fontSize: "11.5px",
          lineHeight: 1.6,
          boxSizing: "border-box",
        }}
      >
        <div style={{ display: "flex", width: "100%", height: 8, marginBottom: 12 }}>
          <div style={{ width: "78%", background: AZUL }} />
          <div style={{ width: "22%", background: ROJO }} />
        </div>

        <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <img
            src={logoIzquierdo}
            alt="Logo compañía"
            style={{ height: 64, width: 64, objectFit: "contain", flexShrink: 0 }}
          />
          <div style={{ flex: 1, textAlign: "center" }}>
            <div style={{ fontSize: 16, fontWeight: 700, color: AZUL, letterSpacing: "0.01em" }}>
              33ª Compañía de Bomberos Voluntarios
            </div>
            <div
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "#444444",
                marginTop: 3,
                textTransform: "uppercase",
                letterSpacing: "0.09em",
              }}
            >
              Subestación 33
            </div>
          </div>
          <img
            src={logoDerecho}
            alt="Logo cuerpo"
            style={{ height: 64, width: 64, objectFit: "contain", flexShrink: 0 }}
          />
        </header>

        <div style={{ margin: "18px 0 14px", textAlign: "center" }}>
          <div
            style={{
              display: "inline-block",
              border: `1px solid ${AZUL}`,
              padding: "7px 28px",
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: AZUL,
            }}
          >
            ACTA ADMINISTRATIVA
          </div>
          <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600 }}>
            No. {texto(acta.correlativo)}
          </div>
          <div style={{ marginTop: 8, height: 2, background: ROJO }} />
        </div>

        <div>
          <p style={parrafo}>
            <strong>PRIMERO.</strong> {identificacion}
          </p>
          <p style={parrafo}>
            <strong>SEGUNDO.</strong> {segundo}
          </p>
          <p style={parrafo}>
            <strong>TERCERO.</strong> {tercero}
          </p>
          <p style={parrafo}>
            <strong>CUARTO.</strong> {cuarto}
          </p>
          <p style={parrafo}>
            <strong>QUINTO.</strong> {quinto}
          </p>
        </div>

        <footer
          style={{
            marginTop: 26,
            borderTop: "1px solid #999999",
            paddingTop: 6,
            fontSize: 10,
            color: "#444444",
            textAlign: "center",
          }}
        >
          Subestación 33, San Lucas Tolimán, Sololá · Generado el {generado}
        </footer>
      </div>
    </>
  );
}
