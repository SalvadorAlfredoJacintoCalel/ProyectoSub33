import { useRef } from "react";

/**
 * Bloqueo síncrono para evitar envíos duplicados (doble toque en móvil).
 * El estado de React (`saving`) no alcanza porque el segundo toque puede
 * ocurrir antes del siguiente render; este ref se actualiza al instante.
 */
export function useSubmitLock() {
  const lockedRef = useRef(false);

  return {
    isLocked: () => lockedRef.current,
    tryLock: () => {
      if (lockedRef.current) return false;
      lockedRef.current = true;
      return true;
    },
    unlock: () => {
      lockedRef.current = false;
    },
  };
}
