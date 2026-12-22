import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { createPortal } from "react-dom";
import {
  Plus,
  RefreshCw,
  FileText,
  Trash2,
  Printer,
  AlertTriangle,
  CheckCircle2,
  Gavel,
} from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { Modal } from "@/app/components/ui/modal";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { focusFirstInvalidFieldSoon } from "@/app/components/ui/fieldError";
import { useAlert } from "@/app/components/ui/AlertContext";
import { getErrorMessage } from "@/services/errors/errorMessage";
import { injectPrintPageRule } from "@/app/components/print/printFormat";
import { getPersonal } from "@/services/personalService";
import type { PersonalResponse } from "@/services/personalService";
import {
  listarActas,
  listarIncumplidas,
  crearActa,
  eliminarActa,
  type Acta,
  type ActaCreate,
  type AsignacionIncumplida,
} from "@/services/actasService";
import { ActaPrintSheet } from "./components/ActaPrintSheet";

const fmtFecha = (v?: string | null) => {
  if (!v) return "—";
  const d = new Date(v.length <= 10 ? `${v}T00:00:00` : v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleDateString("es-GT", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const origenLabel = (v?: string | null) =>
  (v || "").replace(/_/g, " ");

function descripcionHecho(row: AsignacionIncumplida): string {
  const nombre = row.nombreResponsable || "el elemento";
  const unidad = row.unidadCodigo || "—";
  const fecha = fmtFecha(row.fechaProgramada);
  const dias = row.diasAtraso;
  const detalle = (row.instruccion || "").trim();
  const motivo = (row.motivoTardanza || "").trim();
  const estado = row.completada
    ? `El registro se realizó con ${dias} día(s) de atraso.`
    : `A la fecha acumula ${dias} día(s) de atraso sin haber sido cumplida.`;
  const justificacion = motivo
    ? `Motivo de tardanza: ${motivo}.`
    : "No se registró motivo de tardanza.";

  if (row.asignacionTipo === "Mantenimiento") {
    const base = `Se deja constancia que el elemento ${nombre}, en su calidad de piloto asignado, ${row.completada ? "cumplió" : "no cumplió"} con la orden de Mantenimiento No. ${row.asignacionId}, correspondiente a la unidad ${unidad}, programada para el ${fecha}.`;
    const instrucciones = detalle ? ` Instrucciones de la orden: ${detalle}.` : "";
    return `${base} ${estado}${instrucciones} ${justificacion}`.replace(/\s+/g, " ").trim();
  }

  const base = `Se deja constancia que el elemento ${nombre}, en su calidad de piloto o camillero asignado, ${row.completada ? "cumplió" : "no cumplió"} con el servicio de Emergencia No. ${row.asignacionId}, correspondiente a la unidad ${unidad}, programado para el ${fecha}.`;
  const servicio = detalle ? ` Tipo de servicio / descripción: ${detalle}.` : "";
  return `${base} ${estado}${servicio} ${justificacion}`.replace(/\s+/g, " ").trim();
}

interface FormState {
  fecha: string;
  personalId: string;
  nombreInvolucrado: string;
  cargoGrado: string;
  tipoOrigen: ActaCreate["tipoOrigen"];
  asignacionTipo: "Mantenimiento" | "Servicio" | null;
  asignacionId: number | null;
  unidadCodigo: string;
  fechaProgramada: string;
  diasAtraso: number;
  motivoTardanza: string;
  tituloHecho: string;
  descripcion: string;
  resolucion: string;
}

const formVacio = (): FormState => ({
  fecha: new Date().toISOString().slice(0, 10),
  personalId: "",
  nombreInvolucrado: "",
  cargoGrado: "",
  tipoOrigen: "Manual",
  asignacionTipo: null,
  asignacionId: null,
  unidadCodigo: "",
  fechaProgramada: "",
  diasAtraso: 0,
  motivoTardanza: "",
  tituloHecho: "",
  descripcion: "",
  resolucion: "",
});

function ActaPrintModal({ acta, onDone }: { acta: Acta; onDone: () => void }) {
  useEffect(() => {
    injectPrintPageRule("letter", "portrait");
    const timer = setTimeout(() => {
      window.print();
      onDone();
    }, 150);
    return () => clearTimeout(timer);
  }, [acta, onDone]);

  return createPortal(
    <div className="print-sheet">
      <ActaPrintSheet acta={acta} />
    </div>,
    document.body,
  );
}

export function ActasPanel() {
  const { toast, alert } = useAlert();
  const [actas, setActas] = useState<Acta[]>([]);
  const [incumplidas, setIncumplidas] = useState<AsignacionIncumplida[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [miembros, setMiembros] = useState<PersonalResponse[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(formVacio);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [viewActa, setViewActa] = useState<Acta | null>(null);
  const [printActa, setPrintActa] = useState<Acta | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    setLoading(true);
    try {
      const [a, i] = await Promise.all([listarActas(), listarIncumplidas()]);
      setActas(a ?? []);
      setIncumplidas(i ?? []);
    } catch {
      toast.error("No se pudieron cargar las actas.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void cargar();
    getPersonal({ pagina: 1, tamanio: 500, estado: true })
      .then((r) => setMiembros(r.items ?? []))
      .catch(() => setMiembros([]));
  }, [cargar]);

  const pendientes = useMemo(() => incumplidas.filter((x) => !x.tieneActa), [incumplidas]);

  function abrirManual() {
    setForm(formVacio());
    setErrors({});
    setFormOpen(true);
  }

  function abrirDesdeIncumplida(row: AsignacionIncumplida) {
    setForm({
      ...formVacio(),
      tipoOrigen: row.completada ? "Atraso_Asignacion" : "Asignacion_Incumplida",
      personalId: row.personalId ?? "",
      nombreInvolucrado: row.nombreResponsable ?? "",
      cargoGrado: row.cargoGrado ?? "",
      asignacionTipo: row.asignacionTipo,
      asignacionId: row.asignacionId,
      unidadCodigo: row.unidadCodigo ?? "",
      fechaProgramada: row.fechaProgramada?.slice(0, 10) ?? "",
      diasAtraso: row.diasAtraso ?? 0,
      motivoTardanza: row.motivoTardanza ?? "",
      tituloHecho: `${row.completada ? "Atraso en" : "Incumplimiento de"} asignación (${row.asignacionTipo})`,
      descripcion: descripcionHecho(row),
    });
    setErrors({});
    setFormOpen(true);
  }

  async function guardar() {
    const next: Record<string, string> = {};
    if (!form.nombreInvolucrado.trim()) next.nombreInvolucrado = "Selecciona o escribe al involucrado.";
    if (!form.tituloHecho.trim()) next.tituloHecho = "El título del hecho es obligatorio.";
    if (!form.descripcion.trim()) next.descripcion = "Describe el hecho que se hace constar.";
    setErrors(next);
    if (Object.keys(next).length > 0) {
      focusFirstInvalidFieldSoon();
      return;
    }

    setSaving(true);
    try {
      await crearActa({
        fecha: form.fecha || null,
        personalId: form.personalId || null,
        nombreInvolucrado: form.nombreInvolucrado.trim(),
        cargoGrado: form.cargoGrado.trim() || null,
        tipoOrigen: form.tipoOrigen,
        asignacionTipo: form.asignacionTipo,
        asignacionId: form.asignacionId,
        unidadCodigo: form.unidadCodigo.trim() || null,
        fechaProgramada: form.fechaProgramada || null,
        diasAtraso: form.diasAtraso || 0,
        motivoTardanza: form.motivoTardanza.trim() || null,
        tituloHecho: form.tituloHecho.trim(),
        descripcion: form.descripcion.trim(),
        resolucion: form.resolucion.trim() || null,
      });
      toast.success("Acta levantada correctamente.");
      setFormOpen(false);
      await cargar();
    } catch (err) {
      toast.error(getErrorMessage(err, "No se pudo crear el acta. Revisa los datos e intenta de nuevo."));
    } finally {
      setSaving(false);
    }
  }

  function imprimir(acta: Acta) {
    setPrintActa(acta);
  }

  async function confirmarEliminar() {
    if (!deleteId) return;
    const ok = await alert.warning(
      "Eliminar acta",
      "Esta acción elimina permanentemente el acta. ¿Deseas continuar?"
    );
    if (!ok) { setDeleteId(null); return; }
    try {
      await eliminarActa(deleteId);
      toast.success("Acta eliminada.");
      setDeleteId(null);
      await cargar();
    } catch {
      toast.error("No se pudo eliminar el acta.");
    }
  }

  function seleccionarMiembro(id: string) {
    const m = miembros.find((x) => x.personalId === id);
    setForm((p) => ({
      ...p,
      personalId: id,
      nombreInvolucrado: m?.nombreCompleto ?? p.nombreInvolucrado,
      cargoGrado: m?.rangoNombre ?? p.cargoGrado,
    }));
  }

  const th: CSSProperties = {
    textAlign: "left",
    padding: "8px 10px",
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: "0.03em",
    color: "var(--text-3)",
    borderBottom: "1px solid var(--border)",
    whiteSpace: "nowrap",
  };
  const td: CSSProperties = {
    padding: "8px 10px",
    fontSize: 13,
    color: "var(--text-1)",
    borderBottom: "1px solid var(--border)",
    verticalAlign: "middle",
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Bandeja de incumplidas */}
      <section className="rounded-2xl p-4" style={{ background: "var(--bg-card)", boxShadow: "var(--shadow)" }}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold" style={{ color: "var(--text-1)" }}>
              <AlertTriangle size={18} style={{ color: "var(--amber, #d97706)" }} />
              Asignaciones incumplidas o con retraso
            </h2>
            <p className="text-xs" style={{ color: "var(--text-3)" }}>
              Mantenimiento y servicios vencidos sin realizar o completados con atraso.
            </p>
          </div>
          <Button variant="outline" onClick={() => void cargar()} disabled={loading}>
            <RefreshCw size={16} /> {loading ? "Actualizando…" : "Actualizar"}
          </Button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Tipo</th>
                <th style={th}>Unidad</th>
                <th style={th}>Responsable</th>
                <th style={th}>Programada</th>
                <th style={th}>Días atraso</th>
                <th style={th}>Motivo de tardanza</th>
                <th style={th}>Acción</th>
              </tr>
            </thead>
            <tbody>
              {pendientes.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ ...td, textAlign: "center", color: "var(--text-3)" }}>
                    Sin asignaciones pendientes de acta.
                  </td>
                </tr>
              ) : (
                pendientes.map((row) => (
                  <tr key={`${row.asignacionTipo}-${row.asignacionId}`}>
                    <td style={td}>{row.asignacionTipo}</td>
                    <td style={td}>{row.unidadCodigo || "—"}</td>
                    <td style={td}>{row.nombreResponsable || "—"}</td>
                    <td style={td}>{fmtFecha(row.fechaProgramada)}</td>
                    <td style={td}>
                      <span
                        className="rounded-full px-2 py-0.5 text-xs font-semibold"
                        style={{ background: "var(--brand-50)", color: "var(--brand-700, var(--brand-600))" }}
                      >
                        {row.diasAtraso}
                      </span>
                    </td>
                    <td style={{ ...td, maxWidth: 260 }}>{row.motivoTardanza || "—"}</td>
                    <td style={td}>
                      <Button variant="brand-outline" onClick={() => abrirDesdeIncumplida(row)}>
                        <Gavel size={15} /> Levantar acta
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Historial de actas */}
      <section className="rounded-2xl p-4" style={{ background: "var(--bg-card)", boxShadow: "var(--shadow)" }}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold" style={{ color: "var(--text-1)" }}>
              <FileText size={18} style={{ color: "var(--brand-600)" }} />
              Registro histórico de Actas
            </h2>
            <p className="text-xs" style={{ color: "var(--text-3)" }}>{actas.length} acta(s) registrada(s).</p>
          </div>
          <Button variant="brand" onClick={abrirManual}>
            <Plus size={16} /> Nueva acta
          </Button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th}>Correlativo</th>
                <th style={th}>Fecha</th>
                <th style={th}>Involucrado</th>
                <th style={th}>Origen</th>
                <th style={th}>Días atraso</th>
                <th style={th}>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {actas.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ ...td, textAlign: "center", color: "var(--text-3)" }}>
                    Aún no se han levantado actas.
                  </td>
                </tr>
              ) : (
                actas.map((a) => (
                  <tr key={a.id}>
                    <td style={{ ...td, fontFamily: "monospace", fontWeight: 600 }}>{a.correlativo}</td>
                    <td style={td}>{fmtFecha(a.fecha)}</td>
                    <td style={td}>{a.nombreInvolucrado}</td>
                    <td style={td}>{origenLabel(a.tipoOrigen)}</td>
                    <td style={td}>{a.diasAtraso}</td>
                    <td style={td}>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button variant="outline" onClick={() => setViewActa(a)}>
                          <FileText size={15} /> Ver
                        </Button>
                        <Button variant="outline" onClick={() => void imprimir(a)}>
                          <Printer size={15} /> Imprimir
                        </Button>
                        <Button variant="outline" onClick={() => setDeleteId(a.id)}>
                          <Trash2 size={15} /> Eliminar
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Alta de acta */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        size="lg"
        title="Levantar acta administrativa"
        description="El correlativo se genera automáticamente al guardar."
        icon={<Gavel size={22} />}
        footer={
          <>
            <Button variant="outline" onClick={() => setFormOpen(false)} disabled={saving}>Cancelar</Button>
            <Button variant="brand" onClick={() => void guardar()} loading={saving}>Guardar acta</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {form.asignacionId && (
            <div className="rounded-lg border p-3 text-xs" style={{ background: "var(--bg-input)", borderColor: "var(--border)" }}>
              <div className="flex items-center gap-1.5 font-semibold" style={{ color: "var(--text-2)" }}>
                <CheckCircle2 size={14} /> Origen: {form.asignacionTipo} No. {form.asignacionId}
              </div>
              <p style={{ color: "var(--text-1)" }}>
                Unidad {form.unidadCodigo || "—"} · Programada {fmtFecha(form.fechaProgramada)} · {form.diasAtraso} día(s) de atraso
              </p>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>Fecha del acta</label>
              <DateFilterInput value={form.fecha} onChange={(v) => setForm((p) => ({ ...p, fecha: v }))} className="w-full" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>Miembro activo (opcional)</label>
              <select
                value={form.personalId}
                onChange={(e) => seleccionarMiembro(e.target.value)}
                className="w-full rounded-lg px-3 py-2 text-sm outline-none"
                style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
              >
                <option value="">— Escribir manualmente —</option>
                {miembros.map((m) => (
                  <option key={m.personalId} value={m.personalId}>{m.nombreCompleto}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              label="Nombre del involucrado *"
              value={form.nombreInvolucrado}
              onChange={(e) => { setForm((p) => ({ ...p, nombreInvolucrado: e.target.value })); setErrors((p) => ({ ...p, nombreInvolucrado: "" })); }}
              error={errors.nombreInvolucrado}
            />
            <Input
              label="Cargo / Grado"
              value={form.cargoGrado}
              onChange={(e) => setForm((p) => ({ ...p, cargoGrado: e.target.value }))}
            />
          </div>

          <Input
            label="Título del hecho *"
            value={form.tituloHecho}
            onChange={(e) => { setForm((p) => ({ ...p, tituloHecho: e.target.value })); setErrors((p) => ({ ...p, tituloHecho: "" })); }}
            error={errors.tituloHecho}
          />

          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
              Descripción del hecho <span style={{ color: "var(--red)" }}>*</span>
            </label>
            <textarea
              value={form.descripcion}
              onChange={(e) => { setForm((p) => ({ ...p, descripcion: e.target.value })); setErrors((p) => ({ ...p, descripcion: "" })); }}
              rows={6}
              aria-invalid={errors.descripcion ? true : undefined}
              className="w-full min-h-[150px] resize-y rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: "var(--bg-input)", color: "var(--text-1)", border: errors.descripcion ? "1px solid var(--red)" : "1px solid var(--border)" }}
            />
            {errors.descripcion && <p className="mt-1 text-xs" style={{ color: "var(--red)" }}>{errors.descripcion}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>Motivo de la tardanza (si aplica)</label>
            <textarea
              value={form.motivoTardanza}
              onChange={(e) => setForm((p) => ({ ...p, motivoTardanza: e.target.value }))}
              rows={2}
              placeholder="Sin justificación registrada por el asignado"
              className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>Resolución / Observaciones</label>
            <textarea
              value={form.resolucion}
              onChange={(e) => setForm((p) => ({ ...p, resolucion: e.target.value }))}
              rows={2}
              className="w-full resize-none rounded-lg px-3 py-2 text-sm outline-none"
              style={{ background: "var(--bg-input)", color: "var(--text-1)", border: "1px solid var(--border)" }}
            />
            <p className="mt-1 text-xs" style={{ color: "var(--text-3)" }}>
              Ej. Llamada de atención verbal/escrita, plazo de cumplimiento o aceptación de justificación por Jefatura.
            </p>
          </div>
        </div>
      </Modal>

      {/* Vista del acta */}
      <Modal
        open={viewActa !== null}
        onClose={() => setViewActa(null)}
        size="lg"
        title={viewActa ? `Acta ${viewActa.correlativo}` : "Acta"}
        icon={<FileText size={22} />}
        footer={
          <>
            <Button variant="outline" onClick={() => setViewActa(null)}>Cerrar</Button>
            {viewActa && (
              <Button variant="brand" onClick={() => void imprimir(viewActa)}>
                <Printer size={16} /> Imprimir / Guardar PDF
              </Button>
            )}
          </>
        }
      >
        {viewActa && (
          <div className="flex flex-col gap-2 text-sm" style={{ color: "var(--text-1)" }}>
            <p><strong>Fecha:</strong> {fmtFecha(viewActa.fecha)}</p>
            <p><strong>Involucrado:</strong> {viewActa.nombreInvolucrado} {viewActa.cargoGrado ? `(${viewActa.cargoGrado})` : ""}</p>
            <p><strong>Origen:</strong> {origenLabel(viewActa.tipoOrigen)}</p>
            {viewActa.asignacionId && (
              <p><strong>Asignación:</strong> {viewActa.asignacionTipo} No. {viewActa.asignacionId}</p>
            )}
            {viewActa.unidadCodigo && <p><strong>Unidad:</strong> {viewActa.unidadCodigo}</p>}
            {viewActa.fechaProgramada && <p><strong>Fecha programada:</strong> {fmtFecha(viewActa.fechaProgramada)}</p>}
            <p><strong>Días de atraso:</strong> {viewActa.diasAtraso}</p>
            {viewActa.motivoTardanza && <p><strong>Motivo de tardanza:</strong> {viewActa.motivoTardanza}</p>}
            <p><strong>Título del hecho:</strong> {viewActa.tituloHecho}</p>
            <div>
              <strong>Descripción:</strong>
              <p className="mt-1 whitespace-pre-line" style={{ color: "var(--text-2)" }}>{viewActa.descripcion}</p>
            </div>
            {viewActa.resolucion && (
              <div>
                <strong>Resolución:</strong>
                <p className="mt-1 whitespace-pre-line" style={{ color: "var(--text-2)" }}>{viewActa.resolucion}</p>
              </div>
            )}
            <p style={{ color: "var(--text-3)" }}><strong>Creado por:</strong> {viewActa.creadoPor}</p>
          </div>
        )}
      </Modal>

      {/* Confirmar eliminación */}
      <Modal
        open={deleteId !== null}
        onClose={() => setDeleteId(null)}
        size="sm"
        title="Eliminar acta"
        icon={<Trash2 size={22} />}
        footer={
          <>
            <Button variant="outline" onClick={() => setDeleteId(null)}>Cancelar</Button>
            <Button variant="brand" onClick={() => void confirmarEliminar()}>Eliminar</Button>
          </>
        }
      >
        <p className="text-sm" style={{ color: "var(--text-2)" }}>
          Esta acción elimina permanentemente el acta seleccionada. ¿Deseas continuar?
        </p>
      </Modal>

      {printActa && (
        <ActaPrintModal acta={printActa} onDone={() => setPrintActa(null)} />
      )}
    </div>
  );
}
