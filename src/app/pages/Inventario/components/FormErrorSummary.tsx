import { AlertTriangle } from "lucide-react";

export function FormErrorSummary({
  show,
  errors,
  message = "Por favor corrige los campos marcados antes de continuar.",
}: {
  show: boolean;
  errors?: Record<string, string | undefined>;
  message?: string;
}) {
  if (!show) return null;
  const messages = errors
    ? Object.values(errors).filter((v): v is string => Boolean(v && v.trim()))
    : [];
  return (
    <div
      className="mb-4 flex items-start gap-3 rounded-xl border p-3 text-sm"
      role="alert"
      aria-live="polite"
      style={{ borderColor: "var(--brand-300)", background: "var(--brand-100)", color: "var(--brand-700)" }}
    >
      <AlertTriangle size={16} className="mt-0.5 shrink-0" style={{ color: "var(--brand-600)" }} />
      <div className="min-w-0">
        <span>{message}</span>
        {messages.length > 0 && (
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">
            {messages.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
