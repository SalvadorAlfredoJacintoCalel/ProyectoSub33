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

type Payload = Record<string, unknown>;
type CambioPayload = { campo?: unknown; antes?: unknown; despues?: unknown };

const ETIQUETAS_PAYLOAD: Record<string, string> = {
  no_recibo: "No. recibo",
  no_unidad: "No. unidad",
  dpi_nit: "DPI/NIT",
  created_at: "Fecha de creación",
  updated_at: "Última actualización",
  eliminado_en: "Fecha de baja",
  fecha_programada: "Fecha programada",
  completada_en: "Completada en",
  tipo_servicio: "Tipo de servicio",
  tipo_mov_id: "Tipo de movimiento",
  categoria_inv_id: "Categoría",
  responsable_nombre: "Responsable",
  valor_unitario: "Valor unitario",
  stock_actual: "Stock actual",
  stock_minimo: "Stock mínimo",
  unidad_medida: "Unidad de medida",
  origen_recepcion: "Origen de recepción",
  metodo_pago: "Método de pago",
  no_comprobante: "No. comprobante",
};

function esObjeto(valor: unknown): valor is Payload {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function etiquetaCampo(campo: string): string {
  const limpio = campo.replace(/\[\d+\]/g, "").replace(/[._]/g, " ").trim();
  const clave = limpio.toLowerCase().replace(/\s+/g, "_");
  if (ETIQUETAS_PAYLOAD[clave]) return ETIQUETAS_PAYLOAD[clave];
  const separado = limpio.replace(/([a-záéíóúñ])([A-ZÁÉÍÓÚÑ])/g, "$1 $2");
  return separado.charAt(0).toUpperCase() + separado.slice(1);
}

function esCampoMonetario(campo?: string): boolean {
  return Boolean(campo && /monto|costo|valor|saldo|total|precio|ingreso|egreso/i.test(campo));
}

function formatearValor(valor: unknown, campo?: string): string {
  if (valor === null || valor === undefined || valor === "") return "—";
  if (typeof valor === "boolean") return valor ? "Sí" : "No";
  if (typeof valor === "string") {
    if (esCampoMonetario(campo) && /^-?\d+(\.\d+)?$/.test(valor.trim())) {
      return `Q ${Number(valor).toFixed(2)}`;
    }
    return valor;
  }
  if (typeof valor === "number") {
    return esCampoMonetario(campo) ? `Q ${valor.toFixed(2)}` : String(valor);
  }
  if (Array.isArray(valor)) {
    if (valor.length === 0) return "—";
    const visibles = valor.slice(0, 8).map((item) => formatearValor(item));
    const resto = valor.length > 8 ? ` (+${valor.length - 8} más)` : "";
    return visibles.join(" · ") + resto;
  }
  if (esObjeto(valor)) {
    const entradas = Object.entries(valor).filter(([, v]) => v !== null && v !== undefined && v !== "");
    if (entradas.length === 0) return "—";
    return entradas.map(([clave, v]) => `${etiquetaCampo(clave)}: ${formatearValor(v, clave)}`).join(" · ");
  }
  return String(valor);
}

function normalizarModulo(modulo: string): string {
  const normalizado = modulo.trim().toLowerCase();
  return normalizado === "donaciones" || normalizado === "adquisiciones"
    ? "Adquisiciones"
    : modulo;
}

function parsePayload(payload: string | null | undefined): Payload | null {
  if (!payload) return null;
  try {
    const parsed: unknown = JSON.parse(payload);
    return esObjeto(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 border-b border-[var(--divider)] px-3 py-2 last:border-b-0">
      <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        {etiqueta}
      </span>
      <span className="min-w-0 break-words text-sm" style={{ color: "var(--text-1)" }}>
        {valor || "—"}
      </span>
    </div>
  );
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        {titulo}
      </p>
      <div className="overflow-hidden rounded-xl border" style={{ borderColor: "var(--border)", background: "var(--bg-input)" }}>
        {children}
      </div>
    </section>
  );
}

function FilaCambio({ cambio }: { cambio: CambioPayload }) {
  return (
    <div className="grid grid-cols-[140px_1fr] gap-3 border-b border-[var(--divider)] px-3 py-2 last:border-b-0">
      <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
        {etiquetaCampo(String(cambio.campo ?? "Campo"))}
      </span>
      <span className="min-w-0 break-words text-sm" style={{ color: "var(--text-1)" }}>
        <span className="line-through" style={{ color: "var(--text-3)" }}>{formatearValor(cambio.antes, String(cambio.campo ?? ""))}</span>
        <span className="mx-2" style={{ color: "var(--text-3)" }}>→</span>
        <span className="font-semibold">{formatearValor(cambio.despues, String(cambio.campo ?? ""))}</span>
      </span>
    </div>
  );
}

export function DetalleAuditoriaModal({ auditoria, onClose }: DetalleAuditoriaModalProps) {
  if (!auditoria) return null;

  const payload = parsePayload(auditoria.detallePayload);
  const cambios = Array.isArray(payload?.cambios)
    ? payload.cambios.filter(esObjeto) as CambioPayload[]
    : [];
  const datosRegistrados = esObjeto(payload?.dto) ? payload.dto : null;
  const resultado = esObjeto(payload?.resultado) ? payload.resultado : null;
  const registroEliminado = esObjeto(payload?.registroEliminado) ? payload.registroEliminado : null;
  const clavesOcultas = new Set(["dto", "resultado", "cambios", "registroEliminado", "accion", "modulo", "entidadId", "realizadoPor"]);
  const extras = payload
    ? Object.entries(payload).filter(([clave, valor]) => !clavesOcultas.has(clave) && valor !== null && valor !== undefined && valor !== "")
    : [];
  const tieneDetalle = cambios.length > 0 || Boolean(datosRegistrados) || Boolean(resultado) || Boolean(registroEliminado) || extras.length > 0;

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
          <Fila etiqueta="Módulo" valor={normalizarModulo(auditoria.modulo)} />
          <Fila etiqueta="Acción" valor={auditoria.accion} />
          {auditoria.entidadId && <Fila etiqueta="Entidad (ID)" valor={auditoria.entidadId} />}
          <Fila etiqueta="Resumen" valor={auditoria.descripcionLegible || "—"} />
        </div>

        {tieneDetalle ? (
          <div className="max-h-96 space-y-4 overflow-auto pr-1">
            {registroEliminado && (
              <Seccion titulo="Registro eliminado">
                {Object.entries(registroEliminado).map(([clave, valor]) => (
                  <Fila key={clave} etiqueta={etiquetaCampo(clave)} valor={formatearValor(valor, clave)} />
                ))}
              </Seccion>
            )}

            {cambios.length > 0 && (
              <Seccion titulo="Campos modificados">
                {cambios.map((cambio, indice) => (
                  <FilaCambio key={`${String(cambio.campo ?? "campo")}-${indice}`} cambio={cambio} />
                ))}
              </Seccion>
            )}

            {datosRegistrados && (
              <Seccion titulo="Datos registrados">
                {Object.entries(datosRegistrados).map(([clave, valor]) => (
                  <Fila key={clave} etiqueta={etiquetaCampo(clave)} valor={formatearValor(valor, clave)} />
                ))}
              </Seccion>
            )}

            {resultado && (
              <Seccion titulo="Resultado">
                {Object.entries(resultado).map(([clave, valor]) => (
                  <Fila key={clave} etiqueta={etiquetaCampo(clave)} valor={formatearValor(valor, clave)} />
                ))}
              </Seccion>
            )}

            {extras.length > 0 && (
              <Seccion titulo="Información adicional">
                {extras.map(([clave, valor]) => (
                  <Fila key={clave} etiqueta={etiquetaCampo(clave)} valor={formatearValor(valor, clave)} />
                ))}
              </Seccion>
            )}
          </div>
        ) : (
          <p className="rounded-xl border px-3 py-4 text-sm" style={{ borderColor: "var(--border)", background: "var(--bg-input)", color: "var(--text-3)" }}>
            Sin detalle registrado.
          </p>
        )}
      </div>
    </Modal>
  );
}
