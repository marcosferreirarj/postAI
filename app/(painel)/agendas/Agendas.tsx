'use client';

/** Partes interativas de Agendas (nova agenda, lista) e de Custos (controle de gastos). */

import { useState, useTransition } from 'react';
import { ALERTAS_PERCENTUAIS, ESTIMATIVA_POR_FORMATO, PAUSA, type ConfigOrcamento } from '@/lib/orcamento';
import type { Agenda, Fila } from '@/lib/tipos';
import { alternarAgenda, criarAgenda, excluirAgenda, salvarTetoEAlertas } from '../acoes';
import { avisar } from '../Avisos';
import { SoCusto } from '../Plano';
import { DN, Icone, dinheiro } from '../ui';

const EST: Record<Fila, number> = { post: ESTIMATIVA_POR_FORMATO.carrossel, video: ESTIMATIVA_POR_FORMATO.reel_hibrido };
const ATALHOS = [
  ['Dias úteis', [1, 2, 3, 4, 5]],
  ['Seg, Qua, Sex', [1, 3, 5]],
  ['Ter e Qui', [2, 4]],
] as const;

export function NovaAgenda({ gasto, teto }: { gasto: number; teto: number }) {
  const [fila, setFila] = useState<Fila>('post');
  const [dias, setDias] = useState<number[]>([1, 3, 5]);
  const [hs, setHs] = useState<string[]>(['09:00']);
  const [nova, setNova] = useState('12:00');
  const [pendente, iniciar] = useTransition();
  const pm = Math.round(dias.length * hs.length * 4.33);
  const est = EST[fila];
  const add = (h: string) => h && !hs.includes(h) && setHs([...hs, h].sort());

  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2>Nova agenda</h2>
      <p className="small mu" style={{ margin: '-8px 0 0' }}>
        Os horários são de publicação. A geração começa 6 h antes, para dar tempo de aprovar.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b className="small">Fila</b>
          <div className="seg" style={{ gridTemplateColumns: 'repeat(2,minmax(0,1fr))', width: 200 }}>
            {(
              [
                ['post', 'Posts'],
                ['video', 'Reels'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} type="button" className={fila === k ? 'on' : ''} aria-pressed={fila === k} onClick={() => setFila(k)}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <b className="small">Dias</b>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Dias da semana">
            {DN.map((d, k) => (
              <button key={d} type="button" className={`pill${dias.includes(k) ? ' on' : ''}`} aria-pressed={dias.includes(k)} style={{ padding: '0 12px' }} onClick={() => setDias(dias.includes(k) ? dias.filter((x) => x !== k) : [...dias, k].sort())}>
                {d}
              </button>
            ))}
          </div>
          <div className="xs" style={{ display: 'flex', gap: 10 }}>
            {ATALHOS.map(([l, d]) => (
              <button key={l} type="button" className="btn2 sm" style={{ minHeight: 28 }} onClick={() => setDias([...d])}>
                {l}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <b className="small">Horários</b>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {hs.map((h) => (
            <span key={h} className="chip c-mu" style={{ height: 36, padding: '0 6px 0 14px', fontSize: 14, color: 'var(--tx)' }}>
              {h}
              <button type="button" onClick={() => setHs(hs.filter((x) => x !== h))} aria-label={`Remover ${h}`} style={{ width: 26, height: 26, border: 0, borderRadius: 13, background: 'transparent', color: 'var(--mu)', cursor: 'pointer' }}>
                ×
              </button>
            </span>
          ))}
          <input type="time" aria-label="Novo horário" value={nova} onChange={(e) => setNova(e.target.value)} style={{ width: 'auto', height: 36 }} />
          <button type="button" className="btn2 sm" onClick={() => add(nova)}>
            + Horário
          </button>
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, background: 'var(--sf2)' }}>
        <span style={{ flex: '1 1 280px' }}>
          {pm ? (
            <>
              Cerca de{' '}
              <b>
                {pm} {fila === 'post' ? 'posts' : 'Reels'} por mês
              </b>
              <SoCusto>
                , reservando <b>≈ {dinheiro(pm * est)}</b> do teto
                {gasto + pm * est > teto * PAUSA && <b style={{ color: 'var(--bad)' }}> · passa do teto!</b>}
              </SoCusto>
              .
            </>
          ) : (
            'Escolha pelo menos um dia e um horário.'
          )}
        </span>
        <button
          type="button"
          className="btn"
          disabled={!pm || pendente}
          onClick={() => iniciar(async () => void avisar(await criarAgenda({ fila, dias, horarios: hs }), { label: 'Ver', fn: () => location.assign('/calendario') }))}
        >
          {pendente && <span className="spin" />}
          Criar agenda
        </button>
      </div>
    </section>
  );
}

export function ListaAgendas({ agendas }: { agendas: Agenda[] }) {
  const [pendente, iniciar] = useTransition();
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Agendas ({agendas.length})</h2>
      {agendas.length ? (
        agendas.map((a) => (
          <div key={a.id} className="it" style={{ flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={a.ativo} disabled={pendente} onChange={() => iniciar(async () => void avisar(await alternarAgenda(a.id)))} aria-label={a.ativo ? 'Pausar agenda' : 'Ativar agenda'} />
              <span className={`chip ${a.fila === 'post' ? 'c-brand' : 'c-vi'}`}>{a.fila === 'post' ? 'Posts' : 'Reels'}</span>
            </label>
            <span style={{ flex: '1 1 200px' }}>
              <b>{a.dias.map((d) => DN[d]).join(', ')}</b> às {a.horarios.join(', ')}
            </span>
            <span className="small mu">{a.ativo ? 'ativa' : 'pausada'}</span>
            <button
              type="button"
              className="btn2 sm ico"
              style={{ width: 34 }}
              aria-label="Apagar agenda"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  if (avisar(await excluirAgenda(a.id)))
                    avisar({ ok: true, msg: 'Agenda apagada.' }, { label: 'Desfazer', fn: () => iniciar(async () => void avisar(await criarAgenda({ fila: a.fila, dias: a.dias, horarios: a.horarios }))) });
                })
              }
            >
              <Icone n="x" s={15} />
            </button>
          </div>
        ))
      ) : (
        <p className="small mu" style={{ margin: 0 }}>
          Sem agenda, os itens só são gerados quando você clica em Gerar agora.
        </p>
      )}
    </section>
  );
}

export function ControleGastos({ orc, real, reservado, pausadas, email }: { orc: ConfigOrcamento; real: number; reservado: number; pausadas: string[]; email: boolean }) {
  const [teto, setTeto] = useState(String(orc.teto));
  const [pendente, iniciar] = useTransition();
  const salvar = (c: ConfigOrcamento, msg?: string) =>
    iniciar(async () => {
      const r = await salvarTetoEAlertas(c);
      avisar(r.ok && msg ? { ok: true, msg } : r);
    });
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <h2>Controle de gastos</h2>
      <label className="f" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        Teto mensal (R$)
        <input
          type="number"
          min={1}
          max={1000}
          step={0.5}
          value={teto}
          disabled={pendente}
          onChange={(e) => setTeto(e.target.value)}
          onBlur={() => {
            const v = Number(teto);
            if (v !== orc.teto) salvar({ ...orc, teto: v }, `Teto mensal agora é ${dinheiro(v)}; a fila pausa em ${dinheiro(v * PAUSA)}.`);
          }}
          style={{ width: 110, textAlign: 'right' }}
        />
      </label>
      <div className="bar" style={{ height: 10 }}>
        <i style={{ width: `${Math.min(100, (real / orc.teto) * 100)}%` }} />
        <b style={{ left: '95%', top: -4, height: 18 }} />
      </div>
      <div className="xs mu" style={{ display: 'flex', justifyContent: 'space-between' }}>
        <span>
          Real {dinheiro(real)} · reservado {dinheiro(reservado)}
        </span>
        <span>pausa em {dinheiro(orc.teto * PAUSA)}</span>
      </div>
      {pausadas.length > 0 && (
        <div className="small" role="status" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--was)', color: 'var(--wa)' }}>
          <b>Geração pausada por orçamento:</b> {pausadas.map((f) => (f === 'video' ? 'Reels' : 'posts')).join(' e ')}. O próximo item não cabe no
          limite de {dinheiro(orc.teto * PAUSA)}. Volta sozinha quando couber: aumente o teto ou espere a virada do mês.
        </div>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 12, borderTop: '1px solid var(--ln)' }}>
        <b className="small">Alertas no sino e por e-mail</b>
        {ALERTAS_PERCENTUAIS.map((p) => (
          <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              type="checkbox"
              checked={orc.alertas.includes(p)}
              disabled={pendente}
              onChange={(e) => salvar({ ...orc, alertas: e.target.checked ? [...orc.alertas, p] : orc.alertas.filter((x) => x !== p) })}
            />
            {p === 95 ? 'Ao chegar em 95% (perto da pausa da geração)' : `Ao chegar em ${p}%`}
          </label>
        ))}
        <span className="xs mu">Passar do teto (100%) sempre avisa. A pausa da geração também avisa, quando acontece.</span>
        {!email && (
          <span className="xs" style={{ color: 'var(--wa)' }}>
            Sem e-mail configurado (Configurações › E-mail): os alertas ficam só no sino do painel.
          </span>
        )}
      </div>
    </section>
  );
}
