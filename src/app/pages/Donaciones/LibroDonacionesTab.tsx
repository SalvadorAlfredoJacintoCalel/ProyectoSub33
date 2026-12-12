import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Gift, Plus, Printer } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { EmptyState } from "@/app/components/ui/empty-state";
import { Input } from "@/app/components/ui/input";
import { Skeleton } from "@/app/components/ui/skeleton";
import { SelectField } from "@/app/pages/Inventario/components/SelectField";
import { descargarCsv, formatFechaCorta, toCsv } from "@/app/pages/Inventario/components/format";
import { useDataChanged } from "@/hooks/useDataChanged";
import { usePermisos } from "@/hooks/usePermisos";
import { useAuth } from "@/context/AuthContext";
import { donacionService } from "@/services/donacionService";
import { PrintSheetHost } from "@/app/components/print/PrintSheetHost";
import { usePrintList } from "@/app/components/print/usePrintList";
import type { Donacion } from "@/types/donacion";

const MESES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function rangoMes(anio: number, mes: number): { desde: string; hasta: string } {
  const ultimoDia = new Date(anio, mes, 0).getDate();
  return {
    desde: `${anio}-${pad2(mes)}-01`,
    hasta: `${anio}-${pad2(mes)}-${pad2(ultimoDia)}`,
  };
}

function descripcionActivo(d: Donacion): string {
  const materiales = d.materiales?.map((m) => m.descripcion).filter(Boolean).join(", ") ?? "";
  return materiales || d.descripcion || "—";
}

function cantidadActivo(d: Donacion): number {
  const total = d.materiales?.reduce((sum, m) => sum + (Number(m.cantidad) || 0), 0) ?? 0;
  return total > 0 ? total : 1;
}

export function LibroDonacionesTab({ onNuevaCivil }: { onNuevaCivil?: () => void }) {
  const { donaciones: permisosDonaciones } = usePermisos();
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  const [mes, setMes] = useState(() => new Date().getMonth() + 1);
  const [items, setItems] = useState<Donacion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const { desde, hasta } = useMemo(() => rangoMes(anio, mes), [anio, mes]);

  const cargar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await donacionService.getDonaciones({
        pagina: 1,
        tamanio: 1000,
        origen: "Civil",
        desde,
        hasta,
      });
      setItems(res.items ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar el libro mensual civil.");
    } finally {
      setLoading(false);
    }
  }, [desde, hasta]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useDataChanged("donaciones", () => {
    void cargar();
  });

  const { user } = useAuth();
  const impresoPor = (user?.name || user?.username || "Usuario").trim();

  const printList = usePrintList<Donacion>({
    titulo: `Libro mensual civil — ${MESES[mes - 1]} ${anio}`,
    impresoPor,
    filtros: "Origen: Civil",
    fetchAll: async () => items,
    columnas: () => ["Fecha", "No. Recibo", "Donante", "Teléfono", "Activo donado", "Cantidad"],
    filas: (data) =>
      data.map((d) => [
        formatFechaCorta(d.fecha),
        d.noRecibo || "—",
        d.donante || "—",
        d.telefono || "—",
        descripcionActivo(d),
        String(cantidadActivo(d)),
      ]),
  });

  function exportar() {
    const csv = toCsv(
      ["Fecha", "No. Recibo", "Donante", "Teléfono", "Activo donado", "Cantidad"],
      items.map((d) => [
        formatFechaCorta(d.fecha),
        d.noRecibo || "",
        d.donante || "",
        d.telefono || "",
        descripcionActivo(d),
        cantidadActivo(d),
      ]),
    );
    descargarCsv(`libro-mensual-civil-${anio}-${pad2(mes)}.csv`, csv);
  }

  const botonCivil = permisosDonaciones.registrar && onNuevaCivil ? (
    <Button variant="brand-outline" onClick={onNuevaCivil}>
      <Plus size={16} />
      Adquisición Civil
    </Button>
  ) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="flex flex-wrap items-end gap-2">
          <div className="w-36">
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
              Mes
            </label>
            <SelectField
              label=""
              placeholder="Mes"
              value={String(mes)}
              onChange={(v) => setMes(Number(v))}
              options={MESES.map((m, i) => ({ value: String(i + 1), label: m }))}
            />
          </div>
          <div className="w-28">
            <label className="mb-1 block text-xs font-semibold" style={{ color: "var(--text-2)" }}>
              Año
            </label>
            <Input type="number" value={anio} onChange={(e) => setAnio(Number(e.target.value) || anio)} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={exportar} disabled={items.length === 0}>
            <Download size={16} />
            Exportar CSV
          </Button>
          <Button variant="outline" onClick={() => void printList.imprimir()} disabled={items.length === 0}>
            <Printer size={16} />
            Imprimir
          </Button>
        </div>
      </div>

      <div
        className="rounded-2xl p-5"
        style={{ background: "var(--bg-card)", border: "1px solid var(--border)", boxShadow: "var(--shadow)" }}
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
              Libro mensual civil
            </p>
            <h2 className="text-lg font-extrabold" style={{ color: "var(--text-1)" }}>
              {MESES[mes - 1]} {anio}
            </h2>
            <p className="mt-1 text-sm" style={{ color: "var(--text-2)" }}>
              Resumen mensual de adquisiciones civiles recibidas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="rounded-xl px-4 py-3" style={{ background: "var(--bg-hover)" }}>
              <p className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-3)" }}>
                Total de adquisiciones civiles del mes
              </p>
              <p className="text-2xl font-extrabold" style={{ color: "var(--brand-600)" }}>
                {items.length}
                <span className="ml-1 text-xs font-semibold uppercase tracking-wide" style={{ color: "var(--text-2)" }}>
                  {items.length === 1 ? "aporte" : "aportes"}
                </span>
              </p>
            </div>
            {botonCivil}
          </div>
        </div>

        {loading ? (
          <div className="flex flex-col gap-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-10 w-full" />
            ))}
          </div>
        ) : error ? (
          <EmptyState title="No se pudo cargar el libro" description={error} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Gift}
            title="Sin adquisiciones civiles en este mes"
            description={`No hay adquisiciones civiles registradas en ${MESES[mes - 1]} ${anio}.`}
            action={botonCivil}
          />
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr style={{ color: "var(--text-3)" }}>
                    {["Fecha", "No. Recibo", "Donante", "Teléfono", "Activo donado", "Cantidad"].map((h) => (
                      <th
                        key={h}
                        className="border-b px-2 py-2 text-left text-[11px] font-bold uppercase tracking-wide"
                        style={{ borderColor: "var(--border)" }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {items.map((d) => (
                    <tr key={d.donacionId} style={{ color: "var(--text-1)" }}>
                      <td className="border-b px-2 py-2 whitespace-nowrap" style={{ borderColor: "var(--divider)" }}>
                        {formatFechaCorta(d.fecha)}
                      </td>
                      <td className="border-b px-2 py-2" style={{ borderColor: "var(--divider)" }}>
                        {d.noRecibo || "—"}
                      </td>
                      <td className="border-b px-2 py-2" style={{ borderColor: "var(--divider)" }}>
                        {d.donante || "—"}
                      </td>
                      <td className="border-b px-2 py-2 whitespace-nowrap" style={{ borderColor: "var(--divider)" }}>
                        {d.telefono || "—"}
                      </td>
                      <td className="border-b px-2 py-2" style={{ borderColor: "var(--divider)" }}>
                        {descripcionActivo(d)}
                      </td>
                      <td className="border-b px-2 py-2 font-semibold" style={{ borderColor: "var(--divider)" }}>
                        {cantidadActivo(d)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr style={{ color: "var(--text-1)" }}>
                    <td colSpan={5} className="px-2 py-3 text-right text-xs font-bold uppercase tracking-wide">
                      Total de aportes
                    </td>
                    <td className="px-2 py-3 font-extrabold" style={{ color: "var(--brand-600)" }}>
                      {items.length}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="space-y-3 md:hidden">
              {items.map((d) => (
                <div
                  key={d.donacionId}
                  className="rounded-xl border p-3"
                  style={{ borderColor: "var(--border)", background: "var(--bg-card)" }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold" style={{ color: "var(--text-1)" }}>{d.donante || "—"}</p>
                      <p className="text-xs" style={{ color: "var(--text-3)" }}>{formatFechaCorta(d.fecha)}</p>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold" style={{ color: "var(--brand-600)" }}>
                      {cantidadActivo(d)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" style={{ color: "var(--text-2)" }}>
                    <span>Recibo: {d.noRecibo || "—"}</span>
                    {d.telefono && <span>Teléfono: {d.telefono}</span>}
                    <span>{descripcionActivo(d)}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      <PrintSheetHost
        titulo={printList.titulo}
        impresoPor={printList.impresoPor}
        filtros={printList.filtros}
        state={printList.state}
      />
    </div>
  );
}
