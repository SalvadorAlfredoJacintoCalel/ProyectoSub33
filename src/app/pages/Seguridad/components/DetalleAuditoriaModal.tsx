import type { ReactNode } from "react";
import { ScrollText } from "lucide-react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import type { AuditoriaAccion } from "@/services/seguridadService";

interface DetalleAuditoriaModalProps {
  auditoria: AuditoriaAccion | null;
  onClose: () => void;
}

function formatearFecha(iso: string): string {
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return fecha.toLocaleString("es-GT");
}

function formatearPayload(payload: string | null | undefined): string {
  if (!payload) return "Sin detalle registrado.";
  try {
    return JSON.stringify(JSON.parse(payload), null, 2);
  } catch {
    return payload;
  }
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 border-b border-[var(--divider)] py-2 last:border-b-0">
      <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        {etiqueta}
      </span>
      <span className="min-w-0 break-words text-sm" style={{ color: "var(--text-1)" }}>
        {valor || "—"}
      </span>
    </div>
  );
}

export function DetalleAuditoriaModal({ auditoria, onClose }: DetalleAuditoriaModalProps) {
  if (!auditoria) return null;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      variant="glass"
      title="Detalle de la acción"
      description="Información registrada por el sistema sobre esta acción."
      icon={<ScrollText className="size-6" />}
      className="before:absolute before:inset-x-0 before:top-0 before:h-1 before:bg-[var(--grad-primary)]"
      footer={
        <Button variant="brand" onClick={onClose}>
          Cerrar
        </Button>
      }
    >
      <div className="space-y-4">
        <div>
          <Fila etiqueta="Fecha y hora" valor={formatearFecha(auditoria.fechaHora)} />
          <Fila etiqueta="Usuario" valor={`${auditoria.nombreCompleto || auditoria.usuarioNombre || "—"}${auditoria.usuarioUsername ? ` (@${auditoria.usuarioUsername})` : ""}`} />
          <Fila etiqueta="Rol" valor={auditoria.usuarioRol || "—"} />
          <Fila etiqueta="Módulo" valor={auditoria.modulo} />
          <Fila etiqueta="Acción" valor={auditoria.accion} />
          {auditoria.entidadId && <Fila etiqueta="Entidad (ID)" valor={auditoria.entidadId} />}
          <Fila etiqueta="Resumen" valor={auditoria.descripcionLegible || "—"} />
        </div>

        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
            Detalle (payload sanitizado)
          </p>
          <pre
            className="max-h-80 overflow-auto rounded-xl border p-3 text-xs leading-relaxed"
            style={{
              borderColor: "var(--border)",
              background: "var(--bg-input)",
              color: "var(--text-1)",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {formatearPayload(auditoria.detallePayload)}
          </pre>
        </div>
      </div>
    </Modal>
  );
}
