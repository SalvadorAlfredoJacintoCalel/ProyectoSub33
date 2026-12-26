import { useMemo, type CSSProperties } from "react";

export type ModoImpresion = "anual" | "mes";

export interface PeriodoImpresion {
  modo: ModoImpresion;
  anio: number;
  mes: number;
}

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export function periodoImpresionInicial(): PeriodoImpresion {
  const hoy = new Date();
  return { modo: "anual", anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
}

export function rangoImpresion(periodo: PeriodoImpresion) {
  const anio = Number.isFinite(periodo.anio) ? Math.trunc(periodo.anio) : new Date().getFullYear();
  const mes = Math.min(12, Math.max(1, Math.trunc(Number(periodo.mes) || 1)));
  if (periodo.modo === "mes") {
    const mm = String(mes).padStart(2, "0");
    const ultimoDia = new Date(anio, mes, 0).getDate();
    return {
      modo: "mes" as const,
      anio,
      mes,
      desde: `${anio}-${mm}-01`,
      hasta: `${anio}-${mm}-${String(ultimoDia).padStart(2, "0")}`,
      titulo: `${MESES[mes - 1]} ${anio}`,
    };
  }
  return {
    modo: "anual" as const,
    anio,
    mes,
    desde: `${anio}-01-01`,
    hasta: `${anio}-12-31`,
    titulo: `Año ${anio}`,
  };
}

const selectStyle: CSSProperties = {
  border: "1px solid var(--border)",
  background: "var(--bg-input)",
  color: "var(--text-1)",
  borderRadius: 8,
  padding: "6px 8px",
  fontSize: 12,
  outline: "none",
};

export function PrintPeriodSelector({
  value,
  onChange,
  disabled = false,
}: {
  value: PeriodoImpresion;
  onChange: (periodo: PeriodoImpresion) => void;
  disabled?: boolean;
}) {
  const anios = useMemo(() => {
    const actual = new Date().getFullYear();
    const lista = new Set<number>();
    for (let anio = actual - 5; anio <= actual + 1; anio += 1) lista.add(anio);
    if (Number.isFinite(value.anio)) lista.add(value.anio);
    return Array.from(lista).sort((a, b) => b - a);
  }, [value.anio]);

  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Opciones de impresión">
      <span className="text-[11px] font-semibold" style={{ color: "var(--text-3)" }}>
        Impresión:
      </span>
      <select
        aria-label="Modo de impresión"
        title="Modo de impresión"
        value={value.modo}
        onChange={(e) => onChange({ ...value, modo: e.target.value as ModoImpresion })}
        disabled={disabled}
        style={selectStyle}
      >
        <option value="anual">Anual</option>
        <option value="mes">Por mes</option>
      </select>
      {value.modo === "mes" && (
        <select
          aria-label="Mes de impresión"
          title="Mes de impresión"
          value={value.mes}
          onChange={(e) => onChange({ ...value, mes: Number(e.target.value) || 1 })}
          disabled={disabled}
          style={selectStyle}
        >
          {MESES.map((mes, i) => (
            <option key={mes} value={i + 1}>{mes}</option>
          ))}
        </select>
      )}
      <select
        aria-label="Año de impresión"
        title="Año de impresión"
        value={value.anio}
        onChange={(e) => onChange({ ...value, anio: Number(e.target.value) || value.anio })}
        disabled={disabled}
        style={selectStyle}
      >
        {anios.map((anio) => (
          <option key={anio} value={anio}>{anio}</option>
        ))}
      </select>
    </div>
  );
}
