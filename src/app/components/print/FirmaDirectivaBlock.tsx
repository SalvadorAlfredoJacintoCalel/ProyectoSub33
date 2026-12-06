import type { FirmaOficial } from "./firmasOficiales";

/**
 * Bloque oficial de firmas de la directiva (3 arriba + 1 abajo centrada).
 * Formato por cargo: `F)________ / Nombre / Cargo / Registro`.
 */
export function FirmaDirectivaBlock({ firmas }: { firmas: FirmaOficial[] }) {
  const top = firmas.slice(0, 3);
  const bottom = firmas.slice(3);

  return (
    <div style={{ breakInside: "avoid", pageBreakInside: "avoid" }}>
      <div style={{ display: "flex", justifyContent: "space-around", gap: "10px 16px", textAlign: "center" }}>
        {top.map((f) => (
          <FirmaItem key={f.cargo} f={f} fill />
        ))}
      </div>
      {bottom.length > 0 && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: "14px" }}>
          {bottom.map((f) => (
            <FirmaItem key={f.cargo} f={f} fixedWidth />
          ))}
        </div>
      )}
    </div>
  );
}

function FirmaItem({ f, fill, fixedWidth }: { f: FirmaOficial; fill?: boolean; fixedWidth?: boolean }) {
  return (
    <div
      style={{
        flex: fill ? "1 1 0" : undefined,
        width: fixedWidth ? 240 : undefined,
        maxWidth: 280,
        minWidth: 110,
        textAlign: "center",
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3 }}>
        <span style={{ fontSize: 11, fontWeight: 700 }}>F)</span>
        <span style={{ flex: 1, borderBottom: "1px solid #000", height: 22 }} />
      </div>
      <div style={{ fontWeight: 700, fontSize: 11, marginTop: 3 }}>{f.nombre || "\u00A0"}</div>
      <div style={{ fontSize: 10, textTransform: "uppercase", fontWeight: 600 }}>{f.cargo}</div>
      {f.registro && <div style={{ fontSize: 10 }}>{f.registro}</div>}
    </div>
  );
}
