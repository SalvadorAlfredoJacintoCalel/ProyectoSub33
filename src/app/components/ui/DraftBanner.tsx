"use client";

import { Trash2, CloudOff, Check, RefreshCw } from "lucide-react";

interface DraftBannerProps {
  draft: unknown | null;
  online: boolean;
  onDiscard: () => void;
  /** Marca de tiempo del último guardado del borrador. */
  savedAt?: number | null;
  /** Aviso cuando el borrador se actualizó contra datos del servidor. */
  notice?: string | null;
}

function relativeTime(ts: number): string {
  const diffMs = Date.now() - ts;
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "hace un momento";
  if (min < 60) return `hace ${min} min`;
  const horas = Math.floor(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  return `hace ${dias} d`;
}

export function DraftBanner({ draft, online, onDiscard, savedAt, notice }: DraftBannerProps) {
  if (online && draft === null && !notice) return null;

  const texto = !online
    ? "Sin conexión · vuelve a intentarlo cuando tengas internet"
    : notice
      ? notice
      : savedAt
        ? `Borrador guardado · ${relativeTime(savedAt)}`
        : "Borrador guardado";

  return (
    <div
      className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2"
      style={{
        borderColor: "var(--border)",
        background: online ? "var(--bg-hover)" : "var(--brand-50)",
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {!online ? (
          <CloudOff style={{ width: 14, height: 14, color: "var(--brand-600)", flexShrink: 0 }} />
        ) : notice ? (
          <RefreshCw style={{ width: 14, height: 14, color: "var(--brand-600)", flexShrink: 0 }} />
        ) : (
          <Check style={{ width: 14, height: 14, color: "var(--brand-600)", flexShrink: 0 }} />
        )}
        <span
          className="text-[12px] font-semibold truncate"
          style={{ fontFamily: "Inter, sans-serif", color: "var(--text-2)" }}
          title={texto}
        >
          {texto}
        </span>
      </div>
      <button
        type="button"
        onClick={onDiscard}
        className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold transition-colors shrink-0"
        style={{ fontFamily: "Inter, sans-serif", color: "var(--brand-600)" }}
        onMouseEnter={(e) => ((e.currentTarget as HTMLElement).style.background = "var(--brand-100)")}
        onMouseLeave={(e) => ((e.currentTarget as HTMLElement).style.background = "")}
      >
        <Trash2 style={{ width: 12, height: 12 }} />
        Descartar
      </button>
    </div>
  );
}
