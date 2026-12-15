'use client';

/** Calendário do mockup: mês com os itens e as vagas das agendas; arrastar um aprovado para outro dia reagenda. */

import Link from 'next/link';
import { useState, useTransition, type DragEvent, type ReactNode } from 'react';
import { dataSp, instanteSp, proximaVaga, vagasDoDia } from '@/lib/agenda';
import { ESTIMATIVA_POR_FORMATO } from '@/lib/orcamento';
import type { Agenda, Item } from '@/lib/tipos';
import { reagendarItem } from '../acoes';
import { avisar, toast } from '../Avisos';
import { BotaoGerar } from '../Casca';
import { EscolherData } from '../EscolherData';
import { SoCusto } from '../Plano';
import { Cabecalho, ChipStatus, DN, FMT, MES, Miniatura, dinheiro, fhora, titulo } from '../ui';

type ItemCal = Item & { thumb: { url: string; video: boolean } | null };
type Evento = { ordem: string; chip: ReactNode; linha: ReactNode };

const ymd = (a: number, m: number, d: number) => new Date(Date.UTC(a, m, d)).toISOString().slice(0, 10);

export function Calendario({ itens, agendas }: { itens: ItemCal[]; agendas: Agenda[] }) {
  const hoje = dataSp(new Date());
  const [ano, setAno] = useState(Number(hoje.slice(0, 4)));
  const [mes, setMes] = useState(Number(hoje.slice(5, 7)) - 1);
  const [sel, setSel] = useState(hoje);
  const [sobre, setSobre] = useState<string | null>(null);
  const [agendar, setAgendar] = useState<ItemCal | null>(null);
  const [, iniciar] = useTransition();
  const agoraIso = new Date().toISOString();
  const ocupados = new Set(itens.map((i) => i.agendadoPara).filter((x): x is string => !!x));

  const diaDo = (i: ItemCal) => (i.agendadoPara ? dataSp(new Date(i.agendadoPara)) : i.publicadoEm ? dataSp(new Date(i.publicadoEm)) : i.status === 'AGENDADO' ? null : dataSp(new Date(i.criadoEm)));
  const semData = itens.filter((i) => i.status === 'AGENDADO' && !i.agendadoPara);

  function eventos(dia: string): Evento[] {
    const out: Evento[] = [];
    for (const i of itens) {
      if (diaDo(i) !== dia) continue;
      const precisa = i.status === 'PENDENTE_APROVACAO';
      const hora = i.agendadoPara ? fhora(i.agendadoPara) : i.publicadoEm ? fhora(i.publicadoEm) : '';
      const arrasta = i.status === 'AGENDADO';
      out.push({
        ordem: hora || '99',
        chip: (
          <span key={i.id} className="ev" draggable={arrasta} onDragStart={arrasta ? (e) => (e.dataTransfer.setData('text/plain', String(i.codigo)), e.stopPropagation()) : undefined} title={titulo(i)}>
            <i style={{ background: precisa ? 'var(--wa)' : FMT[i.formato].c, borderRadius: precisa ? 4 : 2 }} />
            <span>
              {hora && hora + ' '}
              {i.fila === 'video' ? 'Reel' : 'Post'} #{i.codigo}
              {precisa && ' · aprovar'}
              {i.ferias && ' · férias'}
              {i.experimento && ` · teste ${i.experimento.variante ?? ''}`.trimEnd()}
            </span>
          </span>
        ),
        linha: (
          <div key={i.id} className="it" style={{ padding: 10, flexWrap: 'wrap' }}>
            <Miniatura url={i.thumb?.url} video={i.thumb?.video} w={36} h={50} nome="" />
            <div style={{ flex: '1 1 140px', display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
              <b className="small">
                #{i.codigo} {titulo(i)}
              </b>
              <ChipStatus i={i} />
            </div>
            {precisa ? (
              <Link className="btn sm" href={`/aprovacoes?item=${i.codigo}`}>
                Revisar
              </Link>
            ) : i.status === 'AGENDADO' ? (
              <button type="button" className="btn2 sm" onClick={() => setAgendar(i)}>
                Mudar
              </button>
            ) : null}
          </div>
        ),
      });
    }
    for (const v of vagasDoDia(agendas, dia)) {
      if (v.quando <= agoraIso || ocupados.has(v.quando)) continue;
      const nome = v.fila === 'post' ? 'post' : 'reel';
      out.push({
        ordem: v.hora,
        chip: (
          <span key={v.fila + v.hora} className="ev slot">
            <i style={{ background: v.fila === 'post' ? 'var(--blue)' : 'var(--violet)' }} />
            <span>
              {v.hora} {nome}
            </span>
          </span>
        ),
        linha: (
          <div key={v.fila + v.hora} className="it" style={{ padding: 10, borderStyle: 'dashed' }}>
            <span className="small" style={{ flex: 1 }}>
              <b>{v.hora}</b> · horário livre de {v.fila === 'post' ? 'post' : 'Reel'}
            </span>
            <BotaoGerar formato={v.fila === 'post' ? 'imagem' : 'reel_hibrido'} classe="btn2 sm">
              Gerar para ele
            </BotaoGerar>
          </div>
        ),
      });
    }
    return out.sort((a, b) => a.ordem.localeCompare(b.ordem));
  }

  function soltar(e: DragEvent, dia: string) {
    e.preventDefault();
    setSobre(null);
    const it = itens.find((i) => i.codigo === Number(e.dataTransfer.getData('text/plain')));
    if (!it) return;
    const ag = agendas.find((a) => a.ativo && a.fila === it.fila);
    const hora = it.agendadoPara ? fhora(it.agendadoPara) : (ag?.horarios[0] ?? '09:00');
    const quando = instanteSp(dia, hora).toISOString();
    if (quando <= new Date().toISOString()) return toast('Não dá para agendar no passado.', { bad: true });
    const antes = it.agendadoPara ?? null;
    setSel(dia);
    iniciar(async () => {
      avisar(await reagendarItem({ codigo: it.codigo, quando }), { label: 'Desfazer', fn: () => iniciar(async () => void avisar(await reagendarItem({ codigo: it.codigo, quando: antes }))) });
    });
  }

  const alvo = (dia: string) => ({
    onDragOver: (e: DragEvent) => (e.preventDefault(), setSobre(dia)),
    onDragLeave: () => setSobre(null),
    onDrop: (e: DragEvent) => soltar(e, dia),
  });

  const primeiro = new Date(Date.UTC(ano, mes, 1));
  const celulas: string[] = [];
  for (let k = 0; k < 42; k++) {
    const d = ymd(ano, mes, 1 - primeiro.getUTCDay() + k);
    if (k >= 35 && Number(d.slice(5, 7)) - 1 !== mes) break;
    celulas.push(d);
  }
  const mudarMes = (n: number) => {
    const d = new Date(Date.UTC(ano, mes + n, 1));
    setAno(d.getUTCFullYear());
    setMes(d.getUTCMonth());
  };
  const ativas = agendas.filter((a) => a.ativo);
  const porSemana = ativas.reduce((s, a) => s + a.dias.length * a.horarios.length, 0);
  const custoSemana = ativas.reduce((s, a) => s + a.dias.length * a.horarios.length * (a.fila === 'post' ? ESTIMATIVA_POR_FORMATO.carrossel : ESTIMATIVA_POR_FORMATO.reel_hibrido), 0);
  const [sa, sm, sd] = sel.split('-').map(Number) as [number, number, number];
  const selDow = new Date(Date.UTC(sa, sm - 1, sd)).getUTCDay();
  const doSel = eventos(sel);

  return (
    <main>
      <Cabecalho titulo="Calendário" sub="Arraste um item aprovado para outro dia para reagendar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button type="button" className="btn2 ico" onClick={() => mudarMes(-1)} aria-label="Mês anterior">
            ‹
          </button>
          <b style={{ minWidth: 150, textAlign: 'center', textTransform: 'capitalize' }}>
            {MES[mes]} {ano}
          </b>
          <button type="button" className="btn2 ico" onClick={() => mudarMes(1)} aria-label="Próximo mês">
            ›
          </button>
        </div>
        <button type="button" className="btn2" onClick={() => (setAno(Number(hoje.slice(0, 4))), setMes(Number(hoje.slice(5, 7)) - 1), setSel(hoje))}>
          Hoje
        </button>
      </Cabecalho>
      <div className="small mu" style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        <Legenda cor="var(--blue)">Post e carrossel</Legenda>
        <Legenda cor="var(--violet)">Reel</Legenda>
        <Legenda tracejado>Horário livre da agenda</Legenda>
        <Legenda cor="var(--wa)" redondo>
          Precisa de você
        </Legenda>
      </div>
      <div className="row">
        <section className="card" style={{ flex: '999 1 600px', overflow: 'hidden' }}>
          <div className="cal">
            {DN.map((d) => (
              <span key={d} className="dn">
                {d.toUpperCase()}
              </span>
            ))}
            {celulas.map((dia) => {
              const ev = eventos(dia);
              const [, m, d] = dia.split('-').map(Number) as [number, number, number];
              const cls = ['day', m - 1 !== mes && 'out', dia === hoje && 'today', dia === sel && 'sel', sobre === dia && 'over'].filter(Boolean).join(' ');
              return (
                <div
                  key={dia}
                  className={cls}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSel(dia)}
                  onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setSel(dia))}
                  aria-label={`${d} de ${MES[m - 1]}, ${ev.length} eventos`}
                  aria-pressed={dia === sel}
                  {...alvo(dia)}
                >
                  <span className="dnum">{d}</span>
                  {ev.slice(0, 3).map((x) => x.chip)}
                  {ev.length > 3 && <span className="xs mu">+{ev.length - 3}</span>}
                </div>
              );
            })}
          </div>
        </section>
        <aside style={{ flex: '1 1 280px', maxWidth: 360, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }} {...alvo(sel)}>
            <h2 style={{ fontSize: 16 }}>
              {DN[selDow]}, {sd} de {MES[sm - 1]}
            </h2>
            {doSel.length ? (
              doSel.map((x) => x.linha)
            ) : (
              <p className="small mu" style={{ margin: 0 }}>
                Nada neste dia.
              </p>
            )}
          </section>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2 style={{ fontSize: 16 }}>Sem data</h2>
            <p className="small mu" style={{ margin: 0 }}>
              Aprovados que esperam um horário. Arraste para um dia ou use Agendar.
            </p>
            {semData.length ? (
              semData.map((i) => (
                <div key={i.id} className="it" draggable onDragStart={(e) => e.dataTransfer.setData('text/plain', String(i.codigo))} style={{ padding: 10, cursor: 'grab' }}>
                  <Miniatura url={i.thumb?.url} video={i.thumb?.video} w={32} h={44} nome="" />
                  <span className="small" style={{ flex: 1 }}>
                    <b>#{i.codigo}</b> {titulo(i)}
                  </span>
                  <button type="button" className="btn2 sm" onClick={() => setAgendar(i)}>
                    Agendar
                  </button>
                </div>
              ))
            ) : (
              <span className="small mu">Nenhum item sem data.</span>
            )}
          </section>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <h2 style={{ fontSize: 16 }}>Ritmo da semana</h2>
            <p className="small mu" style={{ margin: 0 }}>
              {porSemana ? (
                <>
                  As agendas ativas criam <b style={{ color: 'var(--tx)' }}>{porSemana} publicações</b> por semana
                  <SoCusto>
                    {' '}
                    e reservam cerca de <b style={{ color: 'var(--tx)' }}>{dinheiro(custoSemana)}</b>
                  </SoCusto>
                  .
                </>
              ) : (
                'Nenhuma agenda ativa. Os horários tracejados aparecem quando você criar uma.'
              )}
            </p>
            <Link href="/agendas" className="small" style={{ fontWeight: 600 }}>
              Ajustar agendas →
            </Link>
          </section>
        </aside>
      </div>
      <EscolherData item={agendar} sugestao={agendar ? proximaVaga(agendas, agendar.fila, ocupados, new Date()) : null} onFechar={() => setAgendar(null)} />
    </main>
  );
}

function Legenda({ cor, tracejado, redondo, children }: { cor?: string; tracejado?: boolean; redondo?: boolean; children: ReactNode }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <i style={{ width: 10, height: 10, borderRadius: redondo ? 5 : 3, ...(tracejado ? { border: '1.5px dashed var(--mu)' } : { background: cor }) }} />
      {children}
    </span>
  );
}
