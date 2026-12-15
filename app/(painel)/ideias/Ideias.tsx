'use client';

/** Aba Ideias: a IA sugere 5 ideias soltas (≈ R$ 0,06); cada uma vira item, tema ou entra na pauta de um tema. */

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import type { Ideia, Tema } from '@/lib/tipos';
import { descartarIdeia, gerarDaIdeia, gerarIdeias, ideiaParaPauta, ideiaParaTema, restaurarIdeia } from '../acoes';
import { avisar } from '../Avisos';
import { usePlano } from '../Plano';
import { FMT, Icone, dinheiro } from '../ui';
import { AnexoReferencia, custoReferencia, montarReferencia } from './AnexoReferencia';

const corEtiqueta = (t: string) => (/\d\d\/\d\d/.test(t) ? 'c-warn' : /m[ée]trica/i.test(t) ? 'c-ok' : 'c-mu');

export function Ideias({ ideias, temas }: { ideias: Ideia[]; temas: Pick<Tema, 'id' | 'tema' | 'fila'>[] }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const custos = usePlano().tem('custos');
  const [pedido, setPedido] = useState('');
  const [considerar, setConsiderar] = useState({ metricas: true, datas: true, negocio: true });
  const [pensando, setPensando] = useState(false);
  const [referencia, setReferencia] = useState<File | null>(null);
  const ver = (codigo: number) => ({ label: 'Ver', fn: () => router.push(`/aprovacoes?item=${codigo}`) });

  return (
    <>
      <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <form
          style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            setPensando(true);
            iniciar(async () => {
              try {
                const ok = avisar(await gerarIdeias({ pedido, ...considerar }, referencia ? await montarReferencia(referencia) : undefined));
                if (ok) setReferencia(null);
              } catch (e) {
                avisar({ ok: false, erro: e instanceof Error ? e.message : String(e) });
              } finally {
                setPensando(false);
              }
            });
          }}
        >
          <label style={{ flex: '1 1 360px', display: 'flex', alignItems: 'center', gap: 10, height: 46, padding: '0 14px', border: '1px solid var(--ln)', borderRadius: 12, background: 'var(--sf)', color: 'var(--violet)' }}>
            <Icone n="spark" />
            <input
              type="text"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              maxLength={500}
              placeholder="Sobre o que você quer falar? Ex.: cafés para o Natal"
              aria-label="Pedido de ideias"
              style={{ border: 0, height: 44, padding: 0, background: 'transparent', color: 'var(--tx)' }}
            />
          </label>
          <button className="btn" disabled={pendente} style={{ minHeight: 46 }}>
            {pensando ? (
              <>
                <span className="spin" />
                Pensando…
              </>
            ) : (
              `Gerar 5 ideias${custos ? ` · ≈ ${dinheiro(0.06 + custoReferencia(referencia))}` : ''}`
            )}
          </button>
        </form>
        <AnexoReferencia arquivo={referencia} onChange={setReferencia} />
        <div className="small mu" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          Considerar:
          {(
            [
              ['metricas', 'Métricas'],
              ['datas', 'Datas do mês'],
              ['negocio', 'Sobre o negócio'],
            ] as const
          ).map(([k, l]) => (
            <label key={k} className="chip c-brand" style={{ height: 30 }}>
              <input type="checkbox" checked={considerar[k]} onChange={(e) => setConsiderar({ ...considerar, [k]: e.target.checked })} style={{ width: 16, height: 16 }} />
              {l}
            </label>
          ))}
        </div>
      </section>
      <div className="row">
        <section style={{ flex: '2 1 560px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 14 }} aria-label="Ideias sugeridas">
          {ideias.length ? (
            ideias.map((d) => (
              <article key={d.id} className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`chip ${FMT[d.formato].cl}`}>{FMT[d.formato].n}</span>
                  {d.etiqueta && <span className={`chip ${corEtiqueta(d.etiqueta)}`}>{d.etiqueta}</span>}
                </div>
                <h3 style={{ fontSize: 16, fontWeight: 700 }}>{d.titulo}</h3>
                <p className="small mu" style={{ margin: 0 }}>
                  {d.descricao}
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 'auto' }}>
                  <button
                    type="button"
                    className="btn sm"
                    style={{ flex: '1 0 auto' }}
                    disabled={pendente}
                    onClick={() =>
                      iniciar(async () => {
                        const r = await gerarDaIdeia(d.id);
                        avisar(r, r.ok ? ver(r.codigo) : {});
                      })
                    }
                  >
                    Gerar agora
                  </button>
                  <button type="button" className="btn2 sm" disabled={pendente} onClick={() => iniciar(async () => void avisar(await ideiaParaTema(d.id)))}>
                    Virar tema
                  </button>
                  <select
                    className="btn2 sm"
                    aria-label="Pôr na pauta de um tema"
                    value=""
                    disabled={pendente || !temas.some((t) => t.fila === FMT[d.formato].fila)}
                    title={temas.some((t) => t.fila === FMT[d.formato].fila) ? 'Pôr no fim da pauta de um tema' : `Nenhum tema de ${FMT[d.formato].fila === 'post' ? 'post' : 'Reel'} ainda`}
                    onChange={(e) => {
                      const temaId = e.target.value;
                      if (temaId) iniciar(async () => void avisar(await ideiaParaPauta(d.id, temaId)));
                    }}
                    style={{ width: 'auto', maxWidth: 130 }}
                  >
                    <option value="">Pôr na pauta…</option>
                    {temas
                      .filter((t) => t.fila === FMT[d.formato].fila)
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.tema}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="btn2 sm ico"
                    style={{ width: 34 }}
                    aria-label="Descartar ideia"
                    disabled={pendente}
                    onClick={() =>
                      iniciar(async () => {
                        const r = await descartarIdeia(d.id);
                        if (r.ok && r.ideia) {
                          const ideia = r.ideia;
                          avisar({ ok: true, msg: 'Ideia descartada.' }, { label: 'Desfazer', fn: () => iniciar(async () => void avisar(await restaurarIdeia(ideia))) });
                        }
                      })
                    }
                  >
                    <Icone n="x" s={15} />
                  </button>
                </div>
              </article>
            ))
          ) : (
            <div className="card empty" style={{ gridColumn: '1/-1' }}>
              <b>Sem ideias na mesa</b>
              <span className="small mu">Escreva um assunto acima ou deixe em branco para a IA sugerir pelo negócio e pelas métricas.</span>
            </div>
          )}
        </section>
      </div>
    </>
  );
}
