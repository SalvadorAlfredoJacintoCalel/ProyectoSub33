import { useEffect, useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import { vehiculosService } from "@/services/vehiculosService";
import { useDataChanged } from "@/hooks/useDataChanged";
import type { AlertaMantenimiento } from "@/types/vehiculos";

export function AlertasMantenimientoBanner() {
  const [alertas, setAlertas] = useState<AlertaMantenimiento[]>([]);
  const [oculto, setOculto] = useState(false);

  const cargar = () => {
    vehiculosService
      .getAlertasMantenimiento()
      .then((r) => setAlertas(r ?? []))
      .catch(() => setAlertas([]));
  };

  useEffect(() => {
    cargar();
  }, []);

  useDataChanged(["vehiculos"], () => {
    cargar();
  });

  if (oculto || alertas.length === 0) return null;

  return (
    <div
      className="flex items-start gap-3 px-4 py-2.5 sm:px-6"
      style={{
        background: "rgba(193,29,29,0.08)",
        borderBottom: "1px solid rgba(193,29,29,0.2)",
      }}
    >
      <AlertTriangle size={16} style={{ color: "var(--red)", flexShrink: 0, marginTop: 2 }} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-bold" style={{ color: "var(--red)" }}>
          Alertas de mantenimiento ({alertas.length})
        </p>
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {alertas.slice(0, 3).map((a) => (
            <li key={`${a.vehiculoId}-${a.tipo}`} className="text-xs truncate" style={{ color: "var(--text-2)" }}>
              {a.mensaje}
            </li>
          ))}
          {alertas.length > 3 && (
            <li className="text-xs" style={{ color: "var(--text-3)" }}>
              y {alertas.length - 3} unidades más...
            </li>
          )}
        </ul>
      </div>
      <button
        type="button"
        onClick={() => setOculto(true)}
        aria-label="Cerrar alertas"
        className="flex items-center justify-center rounded-md p-1 hover:opacity-70"
        style={{ color: "var(--red)", flexShrink: 0 }}
      >
        <X size={15} />
      </button>
    </div>
  );
}
