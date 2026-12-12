'use client';

/** Experimentos: criar (um por vez), parcial do que está rodando, resultado com explicação e "Aplicar vencedor". */

import { useState, useTransition } from 'react';
import { METRICAS, VARIAVEIS, type Experimento, type Metrica, type Variavel } from '@/lib/experimentos';
import { FORMATOS_DA_FILA, type Fila } from '@/lib/tipos';
import { aplicarVencedor, criarExperimento, encerrarExperimento, type NovoExperimento } from '../acoesExperimentos';
import { avisar } from '../Avisos';
import { FMT, fdata } from '../ui';

const DICA: Record<Variavel, string> = {
  horario: 'Ex.: 12:00 e 18:00. A agenda da fila precisa ter os dois horários; conta a hora em que o post saiu.',
  formato: 'Dois formatos da mesma fila.',
  gancho: 'Ex.: "pergunta" e "número (3 erros…)". Itens do experimento usam uma versão só.',
  cta: 'Ex.: "Salve para depois" e "Chame no direct".',
  hashtags: 'Número exato de hashtags, ex.: 0 e 5.',
};
const ESTADO = { rodando: 'Rodando', concluido: 'Concluído', encerrado: 'Encerrado' } as const;

function Novo() {
  const [n, setN] = useState<NovoExperimento>({ variavel: 'gancho', fila: 'post', A: '', B: '', metrica: 'salvamentos', duracao: { tipo: 'semanas', valor: 4 } });
  const [pendente, iniciar] = useTransition();
  const formatos = FORMATOS_DA_FILA[n.fila];
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2>Novo experimento</h2>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <label className="f">
          <span className="small">O que testar</span>
          <select value={n.variavel} onChange={(e) => setN({ ...n, variavel: e.target.value as Variavel, A: '', B: '' })}>
            {Object.entries(VARIAVEIS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          <span className="small">Fila</span>
          <select value={n.fila} onChange={(e) => setN({ ...n, fila: e.target.value as Fila, A: '', B: '' })}>
            <option value="post">Posts</option>
            <option value="video">Reels</option>
          </select>
        </label>
        {(['A', 'B'] as const).map((v) => (
          <label key={v} className="f">
            <span className="small">Variante {v}</span>
            {n.variavel === 'formato' ? (
              <select value={n[v]} onChange={(e) => setN({ ...n, [v]: e.target.value })}>
                <option value="">—</option>
                {formatos.map((f) => (
                  <option key={f} value={f}>
                    {FMT[f].n}
                  </option>
                ))}
              </select>
            ) : (
              <input type={n.variavel === 'horario' ? 'time' : n.variavel === 'hashtags' ? 'number' : 'text'} value={n[v]} onChange={(e) => setN({ ...n, [v]: e.target.value })} maxLength={200} />
            )}
          </label>
        ))}
        <label className="f">
          <span className="small">Medir por</span>
          <select value={n.metrica} onChange={(e) => setN({ ...n, metrica: e.target.value as Metrica })}>
            {Object.entries(METRICAS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          <span className="small">Duração</span>
          <span style={{ display: 'flex', gap: 6 }}>
            <input type="number" min={1} max={60} value={n.duracao.valor} onChange={(e) => setN({ ...n, duracao: { ...n.duracao, valor: Number(e.target.value) } })} style={{ width: 80 }} />
            <select value={n.duracao.tipo} onChange={(e) => setN({ ...n, duracao: { ...n.duracao, tipo: e.target.value as 'semanas' | 'publicacoes' } })}>
              <option value="semanas">semanas</option>
              <option value="publicacoes">publicações</option>
            </select>
          </span>
        </label>
      </div>
      <p className="xs mu" style={{ margin: 0 }}>
        {DICA[n.variavel]} Remix e férias ficam fora. Custo: R$ 0 (usa as vagas que já seriam geradas).
      </p>
      <div>
        <button type="button" className="btn" disabled={pendente} onClick={() => iniciar(async () => void avisar(await criarExperimento(n)))}>
          Começar
        </button>
      </div>
    </section>
  );
}

function Cartao({ e }: { e: Experimento }) {
  const [pendente, iniciar] = useTransition();
  const r = e.resultado;
  const valor = (v: 'A' | 'B') => (e.variavel === 'formato' ? FMT[e[v] as keyof typeof FMT]?.n ?? e[v] : e[v]);
  return (
    <article className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <header style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{VARIAVEIS[e.variavel]}</b>
        <span className="chip">{e.fila === 'post' ? 'Posts' : 'Reels'}</span>
        <span className={`chip ${e.estado === 'rodando' ? 'c-brand' : 'c-ok'}`}>{ESTADO[e.estado]}</span>
        <span className="xs mu" style={{ marginLeft: 'auto' }}>
          desde {fdata(e.inicio)} · {e.duracao.valor} {e.duracao.tipo} · {METRICAS[e.metrica]}
        </span>
      </header>
      <div className="small">
        <b>A:</b> {valor('A')} {e.variavel !== 'horario' && <span className="mu">({e.contagem.A} item(ns))</span>} · <b>B:</b> {valor('B')}{' '}
        {e.variavel !== 'horario' && <span className="mu">({e.contagem.B} item(ns))</span>}
      </div>
      {r && (
        <p className="small" style={{ margin: 0, padding: '8px 12px', borderRadius: 8, background: r.conclusivo ? 'var(--oks)' : 'var(--sf2)' }}>
          {e.estado === 'rodando' && <b>Parcial: </b>}
          {r.explicacao}
        </p>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        {e.estado === 'rodando' && (
          <button type="button" className="btn2 sm" disabled={pendente} onClick={() => iniciar(async () => void avisar(await encerrarExperimento(e.id)))}>
            Encerrar agora
          </button>
        )}
        {e.estado !== 'rodando' && r?.vencedor && !r.aplicadoEm && (
          <button type="button" className={r.conclusivo ? 'btn sm' : 'btn2 sm'} disabled={pendente} onClick={() => iniciar(async () => void avisar(await aplicarVencedor(e.id)))}>
            Aplicar vencedor ({r.vencedor}){r.conclusivo ? '' : ' mesmo assim'}
          </button>
        )}
        {r?.aplicadoEm && <span className="xs mu">Vencedor aplicado em {fdata(r.aplicadoEm)}.</span>}
      </div>
    </article>
  );
}

export function Experimentos({ lista }: { lista: Experimento[] }) {
  return (
    <>
      {!lista.some((e) => e.estado === 'rodando') && <Novo />}
      {lista.length ? lista.map((e) => <Cartao key={e.id} e={e} />) : <p className="mu">Nenhum experimento ainda.</p>}
    </>
  );
}
