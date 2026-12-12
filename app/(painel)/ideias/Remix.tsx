'use client';

/** Aba Remix: campeões dos últimos 90 dias e os botões Remixar / Remixar como Reel. Também usado em Resultados. */

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import type { Formato } from '@/lib/tipos';
import { remixar } from '../acoes';
import { avisar } from '../Avisos';
import { FMT, fdata } from '../ui';

export interface LinhaCampeao {
  id: string;
  codigo: number;
  formato: Formato;
  legenda: string;
  publicadoEm: string | null;
  pontos: number;
  pode: { ok: true } | { ok: false; motivo: string };
}

const CRITERIO: Record<string, (p: number) => string> = {
  salvamentos: (p) => `${p.toFixed(1).replace('.', ',')} salvos por mil alcançados`,
  alcance: (p) => `${Math.round(p).toLocaleString('pt-BR')} de alcance`,
  engajamento: (p) => `${(p * 100).toFixed(1).replace('.', ',')}% de engajamento`,
  custo: (p) => `${p.toFixed(1).replace('.', ',')} salvos por real`,
};

export function BotoesRemix({ id, formato, pode }: { id: string; formato: Formato; pode: LinhaCampeao['pode'] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const ir = (f?: Formato) =>
    iniciar(async () => {
      const r = await remixar(id, f);
      if (avisar(r) && r.ok) router.push(`/aprovacoes?item=${r.codigo}`);
    });
  if (!pode.ok) return <span className="xs mu">{pode.motivo}</span>;
  return (
    <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
      <button type="button" className="btn2 sm" disabled={pendente} onClick={() => ir()}>
        Remixar
      </button>
      {FMT[formato].fila === 'post' && (
        <button type="button" className="btn2 sm" disabled={pendente} onClick={() => ir('reel_hibrido')}>
          Remixar como Reel
        </button>
      )}
    </span>
  );
}

export function Remix({ base, criterio, lista }: { base: number; criterio: string; lista: LinhaCampeao[] }) {
  if (base < 5)
    return (
      <section className="card pad">
        <p className="mu" style={{ margin: 0 }}>
          Ainda não há base para comparar: são precisos 5 posts publicados há mais de 7 dias, com métricas, nos últimos 90 dias (agora: {base}).
        </p>
      </section>
    );
  if (!lista.length)
    return (
      <section className="card pad">
        <p className="mu" style={{ margin: 0 }}>Nenhum post se destacou: campeão é quem está no top 20% e ao menos 1,2 × a mediana ({base} posts na base).</p>
      </section>
    );
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p className="small mu" style={{ margin: 0 }}>
        O remix gera texto e mídia novos a partir do ângulo que funcionou; a legenda original é proibida. Custa o mesmo que um &quot;Gerar agora&quot; e passa pela aprovação.
      </p>
      {lista.map((c) => (
        <div key={c.id} style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid var(--ln)' }}>
          <span className={`chip ${FMT[c.formato].cl}`}>{FMT[c.formato].n}</span>
          <span style={{ flex: '1 1 280px' }}>
            <b>#{c.codigo}</b> {c.legenda.split('\n')[0]!.slice(0, 90)}
            <span className="xs mu" style={{ display: 'block' }}>
              {(CRITERIO[criterio] ?? String)(c.pontos)} · publicado {fdata(c.publicadoEm)}
            </span>
          </span>
          <BotoesRemix id={c.id} formato={c.formato} pode={c.pode} />
        </div>
      ))}
    </section>
  );
}
