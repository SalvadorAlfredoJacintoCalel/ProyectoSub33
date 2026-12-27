import type { ParametroSistema } from "@/services/configuracionService";

export interface FirmaOficial {
  cargo: string;
  nombre: string;
}

export interface FirmaDirectivaDef {
  clave: string;
  regClave: string;
  cargo: string;
  defaultNombre: string;
}

/**
 * Directiva / Firmas Oficiales (4 cargos fijos con nombres precargados).
 * Se editan en Catálogos → "Directiva / Firmas Oficiales" y se guardan en
 * `parametros_sistema`. El nombre precargado se usa como fallback si no hay valor.
 */
export const FIRMAS_OFICIALES: FirmaDirectivaDef[] = [
  { clave: "DIRECTOR_33CIA", regClave: "DIRECTOR_33CIA_REGISTRO", cargo: "Director de 33 Compañía", defaultNombre: "Oficial Osman Churunel" },
  { clave: "JEFE_33CIA", regClave: "JEFE_33CIA_REGISTRO", cargo: "Jefe de 33 Compañía", defaultNombre: "Edgar Orlando Choguaj Juracan" },
  { clave: "SECRETARIO_33CIA", regClave: "SECRETARIO_33CIA_REGISTRO", cargo: "Secretario de 33 Compañía", defaultNombre: "Luis Alberto Yach Queche" },
  { clave: "TESORERO_33CIA", regClave: "TESORERO_33CIA_REGISTRO", cargo: "Tesorero de 33 Compañía", defaultNombre: "Romulo Domingo Barreno Rosales" },
];

/** Claves usadas por el bloque de firmas (para excluirlas de "Otros parámetros"). */
export const FIRMA_CLAVES = FIRMAS_OFICIALES.flatMap((f) => [f.clave, f.regClave]);

/** Compatibilidad de lectura con claves anuales históricas. */
export function resolverAnioFirmas(anio?: number | string | null): string {
  if (typeof anio === "number" && Number.isFinite(anio)) return String(anio);
  const match = String(anio ?? "").match(/\d{4}/);
  return match?.[0] ?? String(new Date().getFullYear());
}

export function claveFirmaAnual(claveBase: string, campo: "NOMBRE" | "CARGO", anio: number | string): string {
  return `${claveBase}_${resolverAnioFirmas(anio)}_${campo}`;
}

export function esClaveFirmaOficial(clave: string): boolean {
  return FIRMAS_OFICIALES.some(
    (f) =>
      clave === f.clave
      || clave === f.regClave
      || clave.startsWith(`${f.clave}_`)
      || clave.startsWith(`${f.regClave}_`)
  );
}

export function buildFirmasOficiales(
  parametros: ParametroSistema[] | null | undefined,
  anio?: number | string | null
): FirmaOficial[] {
  const list = Array.isArray(parametros) ? parametros : [];
  const get = (clave: string) => list.find((p) => p.clave === clave)?.valor?.trim() ?? "";
  const anioFirma = resolverAnioFirmas(anio);
  return FIRMAS_OFICIALES.map((f) => ({
    cargo: f.cargo,
    nombre: get(f.clave) || get(claveFirmaAnual(f.clave, "NOMBRE", anioFirma)) || f.defaultNombre,
  }));
}
