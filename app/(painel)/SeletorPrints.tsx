'use client';

/** Marcar prints do sistema ("Gerar agora" e tema). Marcados são obrigatórios; nenhum = a IA escolhe pelo assunto. */

export type PrintResumo = { id: string; rotulo: string; url: string | null };

export function SeletorPrints({ prints, valor, onChange }: { prints: PrintResumo[]; valor: string[]; onChange: (v: string[]) => void }) {
  if (!prints.length) return null;
  return (
    <fieldset style={{ border: 0, margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }} className="small">
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>Prints do sistema</legend>
      <span className="xs mu">Nenhum marcado: a IA usa os que combinam com o assunto (até 3). Marcados: entram com certeza (até 4).</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {prints.map((p) => {
          const on = valor.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              className={`chip ${on ? 'c-ok' : ''}`}
              aria-pressed={on}
              disabled={!on && valor.length >= 4}
              onClick={() => onChange(on ? valor.filter((x) => x !== p.id) : [...valor, p.id])}
              style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- link assinado */}
              {p.url && <img src={p.url} alt="" style={{ width: 28, height: 20, objectFit: 'cover', borderRadius: 3 }} />}
              {p.rotulo}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
