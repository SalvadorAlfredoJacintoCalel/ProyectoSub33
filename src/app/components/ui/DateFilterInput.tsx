import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
] as const;

const DIAS_SEMANA = ["Do", "Lu", "Ma", "Mi", "Ju", "Vi", "Sá"] as const;

const ANIOS = Array.from({ length: 16 }, (_, i) => 2020 + i);

function parseISO(value?: string | null): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(date.getTime()) ? null : date;
}

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDisplay(value?: string | null): string {
  const date = parseISO(value);
  if (!date) return "";
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}/${date.getFullYear()}`;
}

function hoyISO(): string {
  return toISO(new Date());
}

export interface DateFilterInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  className?: string;
  style?: CSSProperties;
  align?: "left" | "right";
  disabled?: boolean;
  id?: string;
  label?: string;
  required?: boolean;
  error?: string | null;
  validate?: (value: string) => string | null | undefined;
}

export function DateFilterInput({
  value,
  onChange,
  placeholder = "dd/mm/aaaa",
  title = "Seleccionar fecha",
  className,
  style,
  align = "left",
  disabled = false,
  id,
  label,
  required = false,
  error,
  validate,
}: DateFilterInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => (parseISO(value) ?? new Date()).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (parseISO(value) ?? new Date()).getMonth());

  useEffect(() => {
    const date = parseISO(value) ?? new Date();
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth());
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  const selected = parseISO(value);

  const cells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const grid: (number | null)[] = [];
    for (let i = 0; i < firstWeekday; i++) grid.push(null);
    for (let day = 1; day <= daysInMonth; day++) grid.push(day);
    while (grid.length % 7 !== 0) grid.push(null);
    return grid;
  }, [viewYear, viewMonth]);

  function moveMonth(delta: number) {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  }

  function selectDay(day: number) {
    onChange(toISO(new Date(viewYear, viewMonth, day)));
    setOpen(false);
  }

  const todayISO = hoyISO();
  const today = parseISO(todayISO)!;
  const resolvedError = error ?? (validate ? validate(value) : null);
  const showRequiredStar = required && !/\*$/.test(label ?? "");

  return (
    <div
      ref={containerRef}
      className={`relative ${className ?? ""}`}
      style={{
        display: "inline-block",
        ...(label || className?.includes("w-full") ? { width: "100%" } : {}),
      }}
    >
      {label && (
        <label htmlFor={inputId} className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
          {label}
          {showRequiredStar && <span style={{ color: "var(--brand-600)" }}> *</span>}
        </label>
      )}
      <button
        type="button"
        id={inputId}
        disabled={disabled}
        title={title}
        aria-required={required || undefined}
        aria-invalid={resolvedError ? true : undefined}
        aria-describedby={resolvedError ? `${inputId}-error` : undefined}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm outline-none transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        style={{
          borderColor: resolvedError ? "var(--brand-600)" : "var(--border)",
          background: "var(--bg-input)",
          color: value ? "var(--text-1)" : "var(--text-3)",
          minWidth: 132,
          ...style,
        }}
      >
        <CalendarDays size={15} style={{ color: "var(--text-3)", flexShrink: 0 }} />
        <span className="flex-1 text-left whitespace-nowrap">{value ? formatDisplay(value) : placeholder}</span>
      </button>
      {resolvedError && (
        <p id={`${inputId}-error`} className="mt-1 text-xs font-medium" style={{ color: "var(--brand-600)" }}>
          {resolvedError}
        </p>
      )}

      {open && (
        <div
          className={`absolute top-full z-50 mt-1 w-[286px] max-w-[calc(100vw-2rem)] rounded-xl border p-3 shadow-xl right-0 ${align === "right" ? "sm:right-0 sm:left-auto" : "sm:left-0 sm:right-auto"}`}
          style={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
        >
          <div className="mb-2 flex items-center gap-1">
            <button
              type="button"
              onClick={() => moveMonth(-1)}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-2)" }}
              title="Mes anterior"
            >
              <ChevronLeft size={16} />
            </button>
            <select
              value={viewMonth}
              onChange={(e) => setViewMonth(Number(e.target.value))}
              className="min-w-0 flex-1 rounded-md border px-2 py-1.5 text-xs font-semibold outline-none"
              style={{ borderColor: "var(--border)", background: "var(--bg-input)", color: "var(--text-1)" }}
              title="Mes"
            >
              {MESES.map((mes, index) => (
                <option key={mes} value={index}>{mes}</option>
              ))}
            </select>
            <select
              value={viewYear}
              onChange={(e) => setViewYear(Number(e.target.value))}
              className="rounded-md border px-2 py-1.5 text-xs font-semibold outline-none"
              style={{ borderColor: "var(--border)", background: "var(--bg-input)", color: "var(--text-1)" }}
              title="Año"
            >
              {ANIOS.map((anio) => (
                <option key={anio} value={anio}>{anio}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => moveMonth(1)}
              className="rounded-md p-1.5 transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-2)" }}
              title="Mes siguiente"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase" style={{ color: "var(--text-3)" }}>
            {DIAS_SEMANA.map((dia) => (
              <div key={dia} className="py-1">{dia}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((day, index) => {
              if (day === null) return <div key={`empty-${index}`} />;
              const isSelected =
                !!selected &&
                selected.getFullYear() === viewYear &&
                selected.getMonth() === viewMonth &&
                selected.getDate() === day;
              const isToday =
                today.getFullYear() === viewYear &&
                today.getMonth() === viewMonth &&
                today.getDate() === day;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => selectDay(day)}
                  className="flex h-7 items-center justify-center rounded-md text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
                  style={{
                    background: isSelected ? "var(--brand-600)" : "transparent",
                    color: isSelected ? "#fff" : "var(--text-1)",
                    border: isToday && !isSelected ? "1px solid var(--brand-400)" : "1px solid transparent",
                  }}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2" style={{ borderColor: "var(--divider)" }}>
            <button
              type="button"
              onClick={() => { onChange(todayISO); setOpen(false); }}
              className="rounded-md px-2 py-1 text-xs font-bold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--brand-600)" }}
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => { onChange(""); setOpen(false); }}
              className="rounded-md px-2 py-1 text-xs font-bold transition-colors hover:bg-[var(--bg-hover)]"
              style={{ color: "var(--text-2)" }}
            >
              Limpiar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
