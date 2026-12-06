const GUATEMALA_TIME_ZONE = "America/Guatemala";

// Formatea una fecha usando el calendario de Guatemala (UTC-6, sin horario de
// verano). `en-CA` produce YYYY-MM-DD y `sv-SE` produce YYYY-MM-DD HH:mm:ss,
// ambos en el reloj de Guatemala, sin importar la zona del navegador/servidor.
function parts(date: Date, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: GUATEMALA_TIME_ZONE, ...options }).format(date);
}

/** Fecha actual de Guatemala como `YYYY-MM-DD` (sin desfase nocturno). */
export function guatemalaTodayISO(now: Date = new Date()): string {
  return parts(now, { year: "numeric", month: "2-digit", day: "2-digit" });
}

/** Fecha y hora actuales de Guatemala como `YYYY-MM-DD HH:mm:ss`. */
export function guatemalaNow(now: Date = new Date()): string {
  const fecha = parts(now, { year: "numeric", month: "2-digit", day: "2-digit" });
  const hora = new Intl.DateTimeFormat("sv-SE", {
    timeZone: GUATEMALA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(now);
  return `${fecha} ${hora}`;
}

/** Devuelve la fecha (YYYY-MM-DD) en Guatemala para un instante/ISO dado. */
export function guatemalaDateISO(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return parts(d, { year: "numeric", month: "2-digit", day: "2-digit" });
}
