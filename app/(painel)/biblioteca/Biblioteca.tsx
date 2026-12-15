'use client';

/** Biblioteca do mockup: grade de mídias com filtro, histórico com busca e o "Enviar post pronto" ao lado. */

import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type { ItemTela } from '../aprovacoes/Aprovacoes';
import { Modal } from '../Modal';
import { SoCusto } from '../Plano';
import { Cabecalho, ChipStatus, FMT, Icone, dinheiro, nf, titulo } from '../ui';

const FILTROS = [
  ['todas', 'Todas'],
  ['imagens', 'Imagens'],
  ['videos', 'Vídeos'],
  ['enviadas', 'Enviadas por você'],
] as const;
type Filtro = (typeof FILTROS)[number][0];

const criado = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');

type Midia = { i: ItemTela; m: ItemTela['midias'][number]; k: number };
const rotulo = ({ i, k }: Midia) => `#${i.codigo} · ${i.formato === 'carrossel' ? `Lâmina ${k + 1}` : FMT[i.formato].n}`;

export function Biblioteca({ itens, children }: { itens: ItemTela[]; children: ReactNode }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [mf, setMf] = useState<Filtro>('todas');
  const [vista, setVista] = useState<Midia | null>(null);
  const abrir = (codigo: number) => router.push(`/aprovacoes?item=${codigo}`);
  const midias = itens
    .flatMap((i) => i.midias.map((m, k) => ({ i, m, k })))
    .filter(({ i, m }) => mf === 'todas' || (mf === 'videos' ? m.video : mf === 'imagens' ? !m.video : i.feitoComIa !== undefined));
  const v = q.toLowerCase().trim();
  const hist = itens.filter((i) => !v || `${titulo(i)} ${i.legenda} #${i.codigo}`.toLowerCase().includes(v));

  return (
    <main>
      <Cabecalho titulo="Biblioteca" sub="Tudo o que foi gerado, enviado e publicado">
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: 260, maxWidth: '100%', color: 'var(--mu)' }}>
          <Icone n="search" s={16} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por tema ou legenda" aria-label="Buscar na biblioteca" />
        </label>
      </Cabecalho>
      <div className="row">
        <div style={{ flex: '999 1 600px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <h2 style={{ marginRight: 'auto' }}>Mídias</h2>
              {FILTROS.map(([k, l]) => (
                <button key={k} type="button" className={`pill${mf === k ? ' on' : ''}`} aria-pressed={mf === k} onClick={() => setMf(k)}>
                  {l}
                </button>
              ))}
            </div>
            {midias.length ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(140px,1fr))', gap: 12 }}>
                {midias.map(({ i, m, k }) => (
                  <figure key={m.url} style={{ margin: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <button type="button" onClick={() => setVista({ i, m, k })} style={{ padding: 0, border: 0, background: 'none', cursor: 'pointer', position: 'relative' }} aria-label={`Ver a mídia ${rotulo({ i, m, k })}`}>
                      {m.video ? (
                        <video src={`${m.url}#t=0.5`} preload="metadata" muted playsInline style={{ width: '100%', aspectRatio: '4/5', objectFit: 'cover', borderRadius: 10, display: 'block', background: 'var(--sf2)' }} />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
                        <img src={m.url} alt={`Mídia do item ${i.codigo}`} loading="lazy" style={{ width: '100%', aspectRatio: '4/5', objectFit: 'cover', borderRadius: 10, display: 'block' }} />
                      )}
                      {m.video && (
                        <span className="chip" style={{ position: 'absolute', left: 8, top: 8, background: 'rgba(14,16,36,.75)', color: '#fff' }}>
                          <Icone n="play" s={10} />
                          Reel
                        </span>
                      )}
                    </button>
                    <figcaption className="xs mu">{rotulo({ i, m, k })}</figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <div className="empty">
                <span className="small mu">Nenhuma mídia neste filtro.</span>
              </div>
            )}
          </section>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Histórico</h2>
            <div className="scroll">
              <table style={{ minWidth: 640 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '7%' }}>
                      #
                    </th>
                    <th scope="col" style={{ width: '37%' }}>
                      Item
                    </th>
                    <th scope="col" style={{ width: '24%' }}>
                      Situação
                    </th>
                    <th scope="col" className="num" style={{ width: '9%' }}>
                      Nota
                    </th>
                    <SoCusto>
                      <th scope="col" className="num" style={{ width: '10%' }}>
                        Custo
                      </th>
                    </SoCusto>
                    <th scope="col" className="num" style={{ width: '13%' }}>
                      Criado
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {hist.length ? (
                    hist.map((i) => (
                      <tr key={i.id} className="click" onClick={() => abrir(i.codigo)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && abrir(i.codigo)}>
                        <td>{i.codigo}</td>
                        <th scope="row" style={{ fontWeight: 500 }}>
                          {FMT[i.formato].n} · {titulo(i)}
                        </th>
                        <td>
                          <ChipStatus i={i} />
                        </td>
                        <td className="num">{nf(i.nota)}</td>
                        <SoCusto>
                          <td className="num">{i.custo ? dinheiro(i.custo) : '—'}</td>
                        </SoCusto>
                        <td className="num">{criado(i.criadoEm)}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="mu">
                        Nada encontrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
        {children}
      </div>
      <Modal aberto={!!vista} onFechar={() => setVista(null)} rotulo="Mídia">
        {vista && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <h2>{titulo(vista.i)}</h2>
                <span className="small mu">{rotulo(vista)}</span>
              </div>
              {/* Aba nova: com o link vencido (1 h), o erro não toma o lugar do painel. */}
              <a className="btn sm" style={{ marginLeft: 'auto' }} href={`${vista.m.url}&baixar=postAI-${vista.i.codigo}-${vista.k + 1}`} target="_blank" rel="noreferrer">
                <Icone n="down" s={16} />
                Baixar
              </a>
              <button type="button" className="btn2 sm" onClick={() => setVista(null)} aria-label="Fechar">
                <Icone n="x" s={16} />
              </button>
            </div>
            {vista.m.video ? (
              <video src={vista.m.url} controls autoPlay playsInline aria-label={`Vídeo ${rotulo(vista)}`} style={{ width: '100%', height: '70vh', objectFit: 'contain', borderRadius: 10, background: '#000' }} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
              <img src={vista.m.url} alt={(vista.k === 0 && vista.i.textoAlt) || `Mídia ${rotulo(vista)}`} style={{ width: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 10 }} />
            )}
          </>
        )}
      </Modal>
    </main>
  );
}
