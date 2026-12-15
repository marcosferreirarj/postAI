'use client';

/** Aba Férias: prever (por mês) → ativar; com férias ativas, revisão em massa (modo A) e Encerrar agora. */

import Link from 'next/link';
import { useState, useTransition } from 'react';
import type { Ferias as ConfigFerias } from '@/lib/ferias';
import type { Item } from '@/lib/tipos';
import { ativarFerias, aprovarFerias, encerrarFerias, preverFerias, type PedidoFerias, type Previsao } from '../acoesFerias';
import { avisar } from '../Avisos';
import { SoCusto, usePlano } from '../Plano';
import { ChipFormato, ChipStatus, dinheiro, fdata } from '../ui';

const mesBr = (c: string) => new Date(`${c}-15T12:00:00Z`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
const diaBr = (d: string) => d.split('-').reverse().join('/');

function Ativas({ f, itens }: { f: ConfigFerias; itens: Item[] }) {
  const [pendente, iniciar] = useTransition();
  const [nota, setNota] = useState(f.notaMinima);
  const esperando = itens.filter((i) => i.status === 'PENDENTE_APROVACAO');
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2>
        Férias de {diaBr(f.inicio)} a {diaBr(f.fim)} · modo {f.modo}
      </h2>
      <p className="small mu" style={{ margin: 0 }}>
        {f.modo === 'A'
          ? 'Tudo foi criado antes de sair: aprove o que estiver bom. Aprovado mantém a data da vaga; o que não for aprovado fica parado e entra no resumo.'
          : `A IA gera no ritmo das vagas e aprova sozinha com nota ≥ ${String(f.notaMinima).replace('.', ',')}; abaixo disso, descarta e avisa.`}{' '}
        {f.encerrarEm ? 'Encerrando: as agendas voltam na próxima rodada do despacho.' : ''}
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {f.modo === 'A' && esperando.length > 0 && (
          <>
            <label className="small" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              Aprovar todos com nota ≥
              <input type="number" min={0} max={10} step={0.5} value={nota} onChange={(e) => setNota(Number(e.target.value))} style={{ width: 80 }} />
            </label>
            <button type="button" className="btn" disabled={pendente} onClick={() => iniciar(async () => void avisar(await aprovarFerias('todos', nota)))}>
              Aprovar {esperando.filter((i) => (i.nota ?? 0) >= nota).length}
            </button>
          </>
        )}
        {!f.encerrarEm && (
          <button type="button" className="btn2" disabled={pendente} onClick={() => iniciar(async () => void avisar(await encerrarFerias()))} style={{ marginLeft: 'auto' }}>
            Encerrar agora
          </button>
        )}
      </div>
      <div className="scroll">
        <table style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col">Vaga</th>
              <th scope="col" className="num">Nota</th>
              <th scope="col">Situação</th>
              <th scope="col">
                <span className="sr-only">Ações</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {itens.map((i) => (
              <tr key={i.id}>
                <th scope="row" style={{ fontWeight: 500 }}>
                  <ChipFormato f={i.formato} /> <Link href={`/aprovacoes?item=${i.codigo}`}>#{i.codigo}</Link> {i.legenda.split('\n')[0]!.slice(0, 50) || i.tema}
                </th>
                <td>{fdata(i.feriasQuando)}</td>
                <td className="num">{i.nota ?? '—'}</td>
                <td>
                  <ChipStatus i={i} />
                </td>
                <td>
                  {i.status === 'PENDENTE_APROVACAO' && f.modo === 'A' && (
                    <button type="button" className="btn2 sm" disabled={pendente} onClick={() => iniciar(async () => void avisar(await aprovarFerias([i.codigo])))}>
                      Aprovar
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function Ferias({ ativa, itens, hoje, avisoComentarios }: { ativa: ConfigFerias | null; itens: Item[]; hoje: string; avisoComentarios: boolean }) {
  const [p, setP] = useState<PedidoFerias>({ inicio: hoje, fim: hoje, posts: 4, videos: 2, modo: 'A', notaMinima: 8 });
  const { tem } = usePlano();
  const [prev, setPrev] = useState<Previsao | null>(null);
  const [pendente, iniciar] = useTransition();
  if (ativa?.ativo) return <Ativas f={ativa} itens={itens} />;
  const mudar = (campo: keyof PedidoFerias, v: string | number) => (setP({ ...p, [campo]: v }), setPrev(null));
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2>Modo férias</h2>
      <p className="small mu" style={{ margin: 0 }}>
        No período, as agendas param e as vagas das férias assumem (nos melhores horários do seu público, ou nos das agendas).
      </p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="f">
          <span className="small">Início</span>
          <input type="date" value={p.inicio} min={hoje} onChange={(e) => mudar('inicio', e.target.value)} />
        </label>
        <label className="f">
          <span className="small">Fim</span>
          <input type="date" value={p.fim} min={p.inicio} onChange={(e) => mudar('fim', e.target.value)} />
        </label>
        <label className="f">
          <span className="small">Posts</span>
          <input type="number" min={0} max={120} value={p.posts} onChange={(e) => mudar('posts', Number(e.target.value))} style={{ width: 90 }} />
        </label>
        <label className="f">
          <span className="small">Reels</span>
          <input type="number" min={0} max={120} value={p.videos} onChange={(e) => mudar('videos', Number(e.target.value))} style={{ width: 90 }} />
        </label>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
          Como
        </legend>
        <label style={{ display: 'flex', gap: 8 }}>
          <input type="radio" name="modo" checked={p.modo === 'A'} onChange={() => mudar('modo', 'A')} />
          <span>
            <b>A. Tudo antes de sair:</b> gera agora e você aprova em massa; cada item publica na sua vaga.
          </span>
        </label>
        <label style={{ display: 'flex', gap: 8 }}>
          <input type="radio" name="modo" checked={p.modo === 'B'} onChange={() => mudar('modo', 'B')} />
          <span>
            <b>B. Durante, aprovando sozinho:</b> gera no ritmo das vagas e aprova com nota ≥{' '}
            <input type="number" min={7} max={10} step={0.5} value={p.notaMinima} onChange={(e) => mudar('notaMinima', Number(e.target.value))} style={{ width: 70 }} aria-label="Nota mínima" />; abaixo
            disso, descarta e avisa.
          </span>
        </label>
      </fieldset>
      {avisoComentarios && <p className="small" style={{ margin: 0, color: 'var(--wa)' }}>As respostas a comentários estão em &quot;só sugestão&quot;: os comentários vão esperar você até {diaBr(p.fim)}.</p>}
      <div style={{ display: 'flex', gap: 8 }}>
        <button
          type="button"
          className="btn2"
          disabled={pendente}
          onClick={() =>
            iniciar(async () => {
              const r = await preverFerias(p);
              if (r.ok) setPrev(r.previsao);
              else avisar(r);
            })
          }
        >
          {tem('custos') ? 'Prever custo' : 'Conferir se cabe'}
        </button>
        <button type="button" className="btn" disabled={pendente || !prev || prev.naoCabem.length > 0} onClick={() => iniciar(async () => void avisar(await ativarFerias(p)))}>
          Ativar férias
        </button>
      </div>
      {prev && (
        <div className="scroll">
          <table style={{ minWidth: 480 }}>
            <thead>
              <tr>
                <th scope="col">Mês</th>
                <SoCusto>
                  <th scope="col" className="num">Já comprometido</th>
                  <th scope="col" className="num">Previsão das férias</th>
                </SoCusto>
                <th scope="col">Cabe?</th>
              </tr>
            </thead>
            <tbody>
              {Object.keys(prev.porMes)
                .sort()
                .map((c) => (
                  <tr key={c}>
                    <th scope="row" style={{ fontWeight: 500 }}>
                      {mesBr(c)}
                    </th>
                    <SoCusto>
                      <td className="num">{dinheiro(prev.comprometido[c] ?? 0)}</td>
                      <td className="num">{dinheiro(prev.porMes[c]!)}</td>
                    </SoCusto>
                    <td>{prev.naoCabem.includes(c) ? <span className="chip c-bad">Não cabe<SoCusto> (limite {dinheiro(prev.limite)})</SoCusto></span> : <span className="chip c-ok">Cabe</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="xs mu">
            {prev.vagas} vaga(s) · posts às {prev.horarios.post.join(', ')} · Reels às {prev.horarios.video.join(', ')}
          </p>
        </div>
      )}
    </section>
  );
}
