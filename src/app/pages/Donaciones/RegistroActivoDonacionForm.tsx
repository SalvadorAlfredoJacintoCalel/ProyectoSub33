import { useMemo, useState, type ReactNode } from "react";
import { Barcode } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Input } from "@/app/components/ui/input";
import { DateFilterInput } from "@/app/components/ui/DateFilterInput";
import { NumberInput } from "@/app/components/ui/NumberInput";
import { guatemalaTodayISO } from "@/utils/guatemalaTime";

export type OrigenRecepcion = "Central" | "Civil";

export interface RegistroActivoDonacionValue {
  subestacion: string;
  codigo: string;
  fecha: string;
  descripcion: string;
  cantidad: number;
  valorUnitario: number;
  origenRecepcion: OrigenRecepcion;
  donante: string;
  telefono: string;
  noRecibo: string;
}

interface FormErrors {
  codigo?: string;
  fecha?: string;
  descripcion?: string;
  cantidad?: string;
  valorUnitario?: string;
  donante?: string;
}

export function emptyRegistroActivo(mode: OrigenRecepcion = "Central"): RegistroActivoDonacionValue {
  return {
    subestacion: "33",
    codigo: "",
    fecha: guatemalaTodayISO(),
    descripcion: "",
    cantidad: 1,
    valorUnitario: 0,
    origenRecepcion: mode,
    donante: "",
    telefono: "",
    noRecibo: "",
  };
}

function formatQ(n: number): string {
  return "Q " + n.toLocaleString("es-GT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function RegistroActivoDonacionForm({
  mode = "Central",
  initial,
  value,
  onChange,
  onSubmit,
  onCancel,
  beforeSubmit,
  saving = false,
  submitLabel = "Registrar activo",
  cancelLabel = "Cancelar",
  showSubmit = true,
  allowOrigenChange = false,
  children,
}: {
  mode?: OrigenRecepcion;
  initial?: Partial<RegistroActivoDonacionValue>;
  value?: RegistroActivoDonacionValue;
  onChange?: (value: RegistroActivoDonacionValue) => void;
  onSubmit: (value: RegistroActivoDonacionValue) => Promise<boolean | void> | boolean | void;
  onCancel?: () => void;
  beforeSubmit?: () => boolean | Promise<boolean>;
  saving?: boolean;
  submitLabel?: string;
  cancelLabel?: string;
  showSubmit?: boolean;
  allowOrigenChange?: boolean;
  children?: ReactNode;
}) {
  const [internal, setInternal] = useState<RegistroActivoDonacionValue>(() => ({
    ...emptyRegistroActivo(mode),
    ...initial,
    subestacion: initial?.subestacion?.trim() || "33",
    origenRecepcion: mode,
  }));
  const [errors, setErrors] = useState<FormErrors>({});
  const form = value ?? internal;
  const esCivil = form.origenRecepcion === "Civil";

  const total = useMemo(
    () => esCivil
      ? Math.max(0, Number(form.cantidad) || 0)
      : Math.max(0, Number(form.cantidad) || 0) * Math.max(0, Number(form.valorUnitario) || 0),
    [esCivil, form.cantidad, form.valorUnitario]
  );

  function setField<K extends keyof RegistroActivoDonacionValue>(key: K, next: RegistroActivoDonacionValue[K]) {
    const updated = { ...form, [key]: next };
    if (onChange) onChange(updated);
    else setInternal(updated);
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  }

  function validate(): boolean {
    const errs: FormErrors = {};
    if (!esCivil && !form.codigo.trim()) errs.codigo = "El código es obligatorio.";
    if (!form.fecha) errs.fecha = "La fecha es obligatoria.";
    if (!form.descripcion.trim()) errs.descripcion = "La descripción es obligatoria.";
    if (!Number.isFinite(Number(form.cantidad)) || Number(form.cantidad) <= 0) errs.cantidad = "Debe ser mayor a 0.";
    if (!esCivil && (!Number.isFinite(Number(form.valorUnitario)) || Number(form.valorUnitario) < 0)) {
      errs.valorUnitario = "Debe ser mayor o igual a 0.";
    }
    if (esCivil && !form.donante.trim()) errs.donante = "El donante es obligatorio.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  async function handleSubmit() {
    if (!validate()) return;
    if (beforeSubmit) {
      const ok = await beforeSubmit();
      if (ok === false) return;
    }
    const result = await onSubmit({
      ...form,
      subestacion: form.subestacion.trim() || "33",
      codigo: esCivil ? "" : form.codigo.trim(),
      fecha: form.fecha,
      descripcion: form.descripcion.trim(),
      cantidad: Number(form.cantidad) || 1,
      valorUnitario: esCivil ? 0 : Number(form.valorUnitario) || 0,
      origenRecepcion: form.origenRecepcion,
      donante: form.donante.trim(),
      telefono: form.telefono.trim(),
      noRecibo: form.noRecibo.trim(),
    });
    if (result !== false && !showSubmit) {
      if (!onChange) setInternal(emptyRegistroActivo(mode));
      setErrors({});
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {children}

      {allowOrigenChange && (
        <div>
          <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
            Origen *
          </label>
          <select
            value={form.origenRecepcion}
            onChange={(e) => setField("origenRecepcion", e.target.value as OrigenRecepcion)}
            className="w-full rounded-lg border px-3 py-2 text-sm outline-none"
            style={{ borderColor: "var(--border)", color: "var(--text-1)", background: "var(--bg-input)" }}
            title="Origen de la adquisición"
          >
            <option value="Central">Central</option>
            <option value="Civil">Civil</option>
          </select>
        </div>
      )}

      {esCivil ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="Donante *"
              placeholder="Nombre o razón social"
              value={form.donante}
              onChange={(e) => setField("donante", e.target.value)}
              error={errors.donante}
            />
            <Input
              label="Teléfono"
              placeholder="xxxx-xxxx"
              value={form.telefono}
              onChange={(e) => setField("telefono", e.target.value)}
            />
            <DateFilterInput
              label="Fecha *"
              required
              value={form.fecha}
              onChange={(v) => setField("fecha", v)}
              error={errors.fecha}
            />
            <Input
              label="No. Recibo"
              placeholder="No. de recibo"
              value={form.noRecibo}
              onChange={(e) => setField("noRecibo", e.target.value)}
            />
          </div>

          <Input
            label="Descripción de la adquisición *"
            placeholder="Ej. aporte económico, víveres, insumos locales…"
            value={form.descripcion}
            onChange={(e) => setField("descripcion", e.target.value)}
            error={errors.descripcion}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberInput
              label="Cantidad *"
              placeholder="1"
              value={form.cantidad}
              onChange={(v) => setField("cantidad", Number(v) || 0)}
              error={errors.cantidad}
            />
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-[90px_1fr]">
            <Input
              label="Sub."
              value={form.subestacion}
              onChange={(e) => setField("subestacion", e.target.value)}
              maxLength={10}
            />
            <div>
              <label className="mb-1.5 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
                Código *
              </label>
              <Input
                autoFocus
                value={form.codigo}
                onChange={(e) => setField("codigo", e.target.value)}
                startIcon={<Barcode className="size-4" />}
                autoComplete="off"
                placeholder="Escanee con lector de barras o escriba el código..."
                error={errors.codigo}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
              />
            </div>
          </div>

          <DateFilterInput
            label="Fecha *"
            required
            value={form.fecha}
            onChange={(v) => setField("fecha", v)}
            error={errors.fecha}
          />

          <Input
            label="Descripción del activo *"
            placeholder="Ej. Camilla rígida, botiquín, extintor…"
            value={form.descripcion}
            onChange={(e) => setField("descripcion", e.target.value)}
            error={errors.descripcion}
          />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <NumberInput
              label="Cantidad *"
              placeholder="1"
              value={form.cantidad}
              onChange={(v) => setField("cantidad", Number(v) || 0)}
              error={errors.cantidad}
            />
            <NumberInput
              allowDecimal
              label="Valor unitario (Q) *"
              placeholder="0.00"
              value={form.valorUnitario}
              onChange={(v) => setField("valorUnitario", Number(v) || 0)}
              error={errors.valorUnitario}
            />
          </div>

          <div
            className="flex items-center justify-between rounded-xl border px-4 py-3"
            style={{ borderColor: "var(--border)", background: "var(--bg-input)" }}
          >
            <span className="text-sm font-semibold" style={{ color: "var(--text-2)" }}>Total</span>
            <span className="text-lg font-extrabold" style={{ color: "var(--brand-600)" }}>{formatQ(total)}</span>
          </div>
        </>
      )}

      {showSubmit && (
        <div className="flex justify-end gap-3 pt-1">
          {onCancel && (
            <Button type="button" variant="brand-outline" onClick={onCancel}>
              {cancelLabel}
            </Button>
          )}
          <Button type="button" variant="brand" loading={saving} onClick={() => void handleSubmit()}>
            {submitLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
