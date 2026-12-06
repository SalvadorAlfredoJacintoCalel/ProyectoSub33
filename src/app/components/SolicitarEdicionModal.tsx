import { useState } from "react";
import { Modal } from "@/app/components/ui/modal";
import { Button } from "@/app/components/ui/button";
import { useAlert } from "@/app/components/ui/AlertSystem";
import { useAuth } from "@/context/AuthContext";
import { solicitudEdicionService } from "@/services/solicitudEdicionService";
import { getErrorMessage } from "@/services/errors/errorMessage";

interface Props {
  open: boolean;
  modulo: string;
  entidadId: number;
  onClose: () => void;
}

export function SolicitarEdicionModal({ open, modulo, entidadId, onClose }: Props) {
  const [motivo, setMotivo] = useState("");
  const [saving, setSaving] = useState(false);
  const { toast } = useAlert();
  const { user } = useAuth();

  async function handleSubmit() {
    if (!motivo.trim()) {
      toast.warning("Escribe el motivo de la solicitud.");
      return;
    }
    setSaving(true);
    try {
      await solicitudEdicionService.crear({
        modulo,
        entidadId,
        motivo: motivo.trim(),
        solicitanteNombre: user?.name || user?.username || null,
      });
      toast.success("Solicitud enviada. Un administrador la aprobará para permitir la edición.");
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
        <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
          No tienes permiso para editar este registro directamente. Describe el motivo del cambio y un
          administrador lo aprobará para permitir una única edición.
        </p>
        <label className="text-xs font-semibold" style={{ color: "var(--text-2)" }}>
          Motivo / descripción del cambio <span style={{ color: "var(--red)" }}>*</span>
        </label>
        <textarea
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          rows={4}
          placeholder="Describe qué necesitas corregir y por qué..."
          className="w-full rounded-lg px-3 py-2 text-sm outline-none"
          style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
        />
      </div>
    </Modal>
  );
}
