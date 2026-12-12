import { useState } from "react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { useAuth } from "@/context/AuthContext";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { emitDataChanged } from "@/services/refresh/dataRefresh";

interface Props {
  open: boolean;
  modulo: string;
  entidadId: number;
  referencia?: string;
  onClose: () => void;
}

const MODULO_LABEL: Record<string, string> = {
  emergencias: "Emergencias",
  vehiculos: "Vehículos",
  inventario: "Inventario",
  personal: "Personal",
  finanzas: "Finanzas",
  donaciones: "Adquisiciones",
  cupones: "Cupones",
};

export function SolicitarEdicionModal({ open, modulo, entidadId, referencia, onClose }: Props) {
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const { toast } = useAlert();
  const { user } = useAuth();

  const moduloLabel = MODULO_LABEL[modulo] ?? modulo;
  const registroLegible = referencia?.trim() || `Registro #${entidadId}`;

  async function handleSubmit() {
    if (!motivo.trim()) {
      toast.warning("Escribe el motivo de la solicitud.");
      return;
    }
    setSaving(true);
    try {
      const motivoFinal = referencia ? `[${referencia}] ${motivo.trim()}` : motivo.trim();
      await solicitudEdicionService.crear({
        modulo,
        entidadId,
        motivo: motivoFinal,
        solicitanteNombre: user?.name || user?.username || null,
      });
      toast.success("Solicitud enviada. Un administrador la aprobará para permitir la edición.");
      emitDataChanged("notificaciones", "solicitudes");
      setMotivo("");
      onClose();
    } catch (e) {
      toast.error(getErrorMessage(e, "No se pudo enviar la solicitud."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Solicitar autorización de edición"
      footer={
        <>
          <Button variant="outline" type="button" onClick={onClose}>
            Cancelar
          </Button>
          <Button variant="brand" type="button" onClick={handleSubmit} loading={saving}>
            Enviar solicitud
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="rounded-lg px-3 py-2 text-[12px]" style={{ background: "var(--bg-hover)", color: "var(--text-2)" }}>
          <p style={{ margin: 0 }}>
            <strong style={{ color: "var(--text-1)" }}>Permiso solicitado:</strong> Edición de {moduloLabel}
          </p>
          <p style={{ margin: "2px 0 0" }}>
            <strong style={{ color: "var(--text-1)" }}>Módulo:</strong> {moduloLabel}
          </p>
          <p style={{ margin: "2px 0 0" }}>
            <strong style={{ color: "var(--text-1)" }}>Registro:</strong> {registroLegible}
          </p>
        </div>
        <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
          No tienes permiso para editar este registro directamente. Describe con detalle qué necesitas
          modificar y por qué; un administrador autorizará una única edición.
        </p>
        <label className="text-xs font-semibold" style={{ color: "var(--text-2)" }}>
          Motivo / descripción detallada del cambio <span style={{ color: "var(--red)" }}>*</span>
        </label>
        <textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={4}
          placeholder="Describe qué necesitas corregir, qué valores deben cambiar y por qué..."
          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
          style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
        />
      </div>
    </Modal>
  );
}
