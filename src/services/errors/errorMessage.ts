import { ApiError } from "@/types/api";

/**
 * Extrae el mensaje que el backend envió (campo `mensaje`, `message` o
 * `detalle`) para mostrárselo al usuario en lugar de un texto genérico.
 */
export function getErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    const message = error.message?.trim();
    return message && message !== `Error ${error.status}` ? message : fallback;
  }
  if (error instanceof Error) {
    const message = error.message?.trim();
    return message || fallback;
  }
  return fallback;
}

/** Código de negocio devuelto por el backend (si existe). */
export function getErrorCode(error: unknown): string | null {
  if (error instanceof ApiError) {
    const code = error.data?.codigo;
    return typeof code === "string" ? code : null;
  }
  return null;
}
