'use client';

/** Tela Aprovações do mockup: fila à esquerda, prévia + legenda + decisão à direita; atalhos A, R, J e K. */

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { juntarHashtags, MAX_LEGENDA_IG, separarHashtags } from '@/lib/hashtags';
import { MAX_REESCRITAS, NOTA_MINIMA } from '@/lib/pipeline';
import { FORMATOS, type Formato, type Item } from '@/lib/tipos';
import { aprovar, excluirItem, melhorarLegenda, refazer, salvarLegenda, tentarItemDeNovo, voltarParaFila } from '../acoes';
import { desfazerAcao, escolherVersao } from '../acoesPiloto';
import { avisar, toast } from '../Avisos';
import { BotaoGerar } from '../Casca';
import { EscolherData } from '../EscolherData';
import { Cabecalho, ChipCusto, ChipFormato, ChipNota, ChipStatus, FMT, Icone, Miniatura, deCampoData, dinheiro, fhora, nf, situacao, titulo, type Grupo } from '../ui';

export type ItemTela = Item & { midias: { url: string; video: boolean }[]; custo: number };

const FILTROS: [Grupo, string][] = [
  ['pendente', 'Pendentes'],
  ['aprovado', 'Aprovados'],
  ['agendado', 'Agendados'],
  ['publicado', 'Publicados'],
  ['erro', 'Com erro'],
];
const MOTIVOS = ['Gancho fraco', 'Imagem não combina', 'Legenda longa', 'Fora do tom', 'Narração rápida'];
const grupoFiltro = (g: Grupo): Grupo => (g === 'gerando' ? 'pendente' : g);

export function Aprovacoes({ itens, inicial }: { itens: ItemTela[]; inicial: number | null }) {
  const doInicial = itens.find((i) => i.codigo === inicial);
  const [filtro, setFiltro] = useState<Grupo>(doInicial ? grupoFiltro(situacao(doInicial).grupo) : 'pendente');
  const [ffmt, setFfmt] = useState<Formato | 'todos'>('todos');
  const [sel, setSel] = useState<number | null>(inicial);
  const cont = (g: Grupo) => itens.filter((i) => grupoFiltro(situacao(i).grupo) === g).length;
  const lista = itens.filter((i) => grupoFiltro(situacao(i).grupo) === filtro && (ffmt === 'todos' || i.formato === ffmt));
  const it = lista.find((i) => i.codigo === sel) ?? lista[0] ?? null;

  useEffect(() => {
    if (it) window.history.replaceState(null, '', `/aprovacoes?item=${it.codigo}`);
  }, [it]);

  // Atalhos: J/K navegam, A aprova, R vai para o motivo da refação.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const a = document.activeElement;
      const digitando = a && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || (a.tagName === 'INPUT' && !['checkbox', 'radio'].includes((a as HTMLInputElement).type)));
      if (digitando || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
      const i = lista.findIndex((x) => x.codigo === it?.codigo);
      const t = e.key.toLowerCase();
      if (t === 'j' && i < lista.length - 1) setSel(lista[i + 1]!.codigo);
      if (t === 'k' && i > 0) setSel(lista[i - 1]!.codigo);
      if (t === 'a') document.getElementById('btn-aprovar')?.click();
      if (t === 'r' && document.getElementById('motivo')) {
        e.preventDefault();
        document.getElementById('motivo')!.focus();
      }
    };
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [lista, it]);

  const proximoPendente = () => itens.find((i) => i.status === 'PENDENTE_APROVACAO' && i.codigo !== it?.codigo)?.codigo ?? null;

  return (
    <main>
      <Cabecalho titulo="Aprovações" sub="Revise, ajuste e aprove antes de publicar">
        <span className="small mu desk">
          Atalhos: <span className="kbd">A</span> aprova · <span className="kbd">R</span> refaz · <span className="kbd">J</span>/<span className="kbd">K</span> navega
        </span>
        <Link href="/biblioteca#enviar" className="btn2">
          <Icone n="up" s={16} />
          Enviar post pronto
        </Link>
        <BotaoGerar />
      </Cabecalho>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {FILTROS.map(([k, l]) => (
          <button key={k} type="button" className={`pill${filtro === k ? ' on' : ''}`} aria-pressed={filtro === k} onClick={() => (setFiltro(k), setSel(null))}>
            {l} {cont(k)}
          </button>
        ))}
        <span style={{ flex: 1 }} />
        <label className="small mu" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          Formato
          <select value={ffmt} onChange={(e) => setFfmt(e.target.value as Formato | 'todos')} style={{ width: 'auto', height: 36 }}>
            <option value="todos">Todos</option>
            {FORMATOS.map((f) => (
              <option key={f} value={f}>
                {FMT[f].n}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="row">
        <section className="q" aria-label="Fila">
          {lista.length ? (
            lista.map((i) => {
              const gerando = situacao(i).gerando;
              return (
                <button key={i.id} type="button" className={`qi${i.codigo === it?.codigo ? ' on' : ''}`} onClick={() => setSel(i.codigo)} aria-current={i.codigo === it?.codigo}>
                  <Miniatura url={i.midias[0]?.url} video={i.midias[0]?.video} w={54} h={76} gerando={gerando} nome={FMT[i.formato].n} />
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <span className="xs mu">
                      #{i.codigo} · {FMT[i.formato].n} · {fhora(i.criadoEm)}
                    </span>
                    <span style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.35 }}>{titulo(i)}</span>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {gerando ? (
                        <ChipStatus i={i} />
                      ) : (
                        <>
                          <ChipNota nota={i.nota} />
                          <ChipCusto custo={i.custo} />
                        </>
                      )}
                    </span>
                  </span>
                </button>
              );
            })
          ) : (
            <div className="card empty">
              <b>Nenhum item aqui</b>
              <span className="small mu">Troque o filtro ou gere um item novo.</span>
            </div>
          )}
          <div className="small mu" style={{ padding: 14, borderRadius: 12, border: '1px dashed var(--ln)' }}>
            Também dá para aprovar pelo WhatsApp: responda <b style={{ color: 'var(--tx)' }}>A {it?.codigo ?? 12}</b> para aprovar ou <b style={{ color: 'var(--tx)' }}>R {it?.codigo ?? 12} motivo</b> para pedir refação.
          </div>
        </section>
        {it ? (
          <Detalhe key={`${it.id}-${it.versaoEscolhida?.letra ?? ''}-${it.status}`} it={it} aoDecidir={() => setSel(proximoPendente())} />
        ) : (
          <section className="card det" style={{ alignItems: 'center', justifyContent: 'center', minHeight: 300 }}>
            <div className="empty">
              <b>Selecione um item</b>
              <span className="small mu">A prévia, a legenda e as ações aparecem aqui.</span>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}

/** Rascunho no TikTok: só a entrega (não dá para saber pela API se você publicou). */
function ChipTiktok({ i }: { i: Pick<Item, 'tkEstado' | 'tkErro'> }) {
  const [rotulo, cl] =
    i.tkEstado === 'entregue' ? ['TikTok: rascunho entregue', 'c-ok'] : i.tkEstado === 'erro' ? ['TikTok: erro', 'c-bad'] : i.tkEstado === 'enviando' || i.tkEstado === 'processando' ? ['TikTok: enviando', 'c-mu'] : ['+ TikTok', 'c-mu'];
  return (
    <span className={`chip ${cl}`} title={i.tkErro ?? undefined}>
      {rotulo}
    </span>
  );
}

function Previa({ it }: { it: ItemTela }) {
  const s = situacao(it);
  const imagens = it.midias.filter((m) => !m.video);
  const video = it.midias.find((m) => m.video);
  if (video) return <video src={video.url} controls playsInline preload="metadata" aria-label={`Vídeo do item ${it.codigo}`} />;
  if (imagens.length > 1)
    return (
      <>
        <div className="slides">
          {imagens.map((m, k) => (
            // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
            <img key={m.url} src={m.url} alt={k === 0 && it.textoAlt ? it.textoAlt : `Lâmina ${k + 1}`} />
          ))}
        </div>
        <span style={{ position: 'absolute', right: 10, top: 10 }} className="chip c-mu">
          {imagens.length} lâminas · deslize
        </span>
      </>
    );
  // eslint-disable-next-line @next/next/no-img-element -- link assinado do R2
  if (imagens[0]) return <img src={imagens[0].url} alt={it.textoAlt || `Prévia de ${titulo(it)}`} style={{ objectFit: 'contain' }} />;
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, color: '#fff', padding: 20, textAlign: 'center' }}>
      {s.gerando ? (
        <>
          <span className="spin" style={{ width: 28, height: 28, borderRadius: 14 }} />
          <b>{s.rotulo}…</b>
        </>
      ) : (
        <>
          <b style={{ fontSize: 17 }}>{titulo(it)}</b>
          <span style={{ opacity: 0.7, fontSize: 13 }}>Prévia {FMT[it.formato].n}</span>
        </>
      )}
    </div>
  );
}

function Detalhe({ it, aoDecidir }: { it: ItemTela; aoDecidir: () => void }) {
  const s = situacao(it);
  const pend = it.status === 'PENDENTE_APROVACAO';
  const [leg, setLeg] = useState(it.legenda);
  const salva = useRef(it.legenda);
  const [motivo, setMotivo] = useState('');
  const [modo, setModo] = useState<'proximo' | 'agora' | 'data'>('proximo');
  const [quando, setQuando] = useState('');
  const [tag, setTag] = useState('');
  const [data, setData] = useState(false);
  const [pendente, iniciar] = useTransition();
  const { texto, tags } = useMemo(() => separarHashtags(leg), [leg]);
  const video = FMT[it.formato].fila === 'video';

  function guardar(nova: string) {
    setLeg(nova);
    if (nova === salva.current) return;
    iniciar(async () => {
      const r = await salvarLegenda(it.codigo, nova);
      if (avisar(r)) salva.current = nova;
    });
  }

  const fazer = (f: () => Promise<{ ok: true; msg?: string } | { ok: false; erro: string }>, depois?: () => void) =>
    iniciar(async () => {
      if (avisar(await f())) depois?.();
    });

  const excluir = () => confirm(`Excluir o item #${it.codigo} e toda a mídia dele? Não dá para desfazer.`) && fazer(() => excluirItem(it.codigo), aoDecidir);

  function decidirAprovar() {
    if (modo === 'data' && !quando) {
      toast('Escolha a data e a hora.', { bad: true });
      return document.getElementById('quando')?.focus();
    }
    fazer(async () => {
      if (leg !== salva.current) {
        const r = await salvarLegenda(it.codigo, leg);
        if (!r.ok) return r;
      }
      return aprovar({ codigo: it.codigo, modo, quando: modo === 'data' ? deCampoData(quando) : null });
    }, aoDecidir);
  }

  return (
    <article className="card det">
      <div style={{ flex: '0 1 280px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="pv">
          <Previa it={it} />
        </div>
        <div className="small mu" style={{ display: 'flex', justifyContent: 'space-between' }}>
          <span>{video ? `1080 × 1920${it.duracaoAlvo ? ` · ${it.duracaoAlvo} s` : ''}` : '1080 × 1350'}</span>
          <span>{it.feitoComIa !== undefined ? 'Enviado por você' : `Criado ${fhora(it.criadoEm)}`}</span>
        </div>
      </div>
      <div style={{ flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <ChipFormato f={it.formato} />
          <ChipStatus i={it} />
          {it.feitoComIa !== false && <span className="chip c-mu">Feito com IA</span>}
          {it.reescritas > 0 && <span className="chip c-mu">{it.reescritas} reescrita{it.reescritas > 1 ? 's' : ''}</span>}
          {(it.destinos ?? []).includes('youtube') && <span className="chip c-mu">+ YouTube</span>}
          {(it.destinos ?? []).includes('tiktok') && <ChipTiktok i={it} />}
        </div>
        <h2 style={{ fontSize: 21 }}>
          #{it.codigo} {titulo(it)}
        </h2>
        {it.erro && (
          <p className="small" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: 'var(--bads)', color: 'var(--bad)' }}>
            {it.erro}
          </p>
        )}
        {it.tkEstado !== 'entregue' && it.tkErro && (
          <p className="small" style={{ margin: 0, padding: '10px 12px', borderRadius: 10, background: 'var(--bads)', color: 'var(--bad)' }}>
            TikTok: {it.tkErro}
          </p>
        )}
        {it.aprovadoPor && (
          <div className="small" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--vis)', color: 'var(--vi)' }}>
            <Icone n="bolt" s={16} />
            <span style={{ flex: '1 1 200px' }}>
              Aprovado pela regra <b>{it.aprovadoPor.regra}</b> · nota {nf(it.aprovadoPor.nota)}
            </span>
            {(it.status === 'AGENDADO' || it.status === 'APROVADO') && (
              <button type="button" className="btn2 sm" disabled={pendente} onClick={() => fazer(() => desfazerAcao(it.aprovadoPor!.acaoAutoId), aoDecidir)}>
                Vetar
              </button>
            )}
          </div>
        )}
        {!!it.versoes?.length && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {pend && !it.versaoEscolhida && (
              <span className="chip c-warn" style={{ alignSelf: 'flex-start' }}>
                Escolha a versão para aprovar
              </span>
            )}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
              {it.versoes.map((v) => {
                const em = it.versaoEscolhida?.letra === v.letra;
                return (
                  <div key={v.letra} className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6, borderColor: em ? 'var(--btn)' : undefined, borderWidth: em ? 2 : undefined }}>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <b>Versão {v.letra}</b>
                      <span className="chip c-mu">{v.angulo || 'sem ângulo'}</span>
                      <ChipNota nota={v.nota} />
                      {em && <span className="chip c-brand">{it.versaoEscolhida?.por === 'ia' ? 'Escolhida pela IA' : 'Em uso'}</span>}
                    </span>
                    <span className="small" style={{ fontWeight: 600 }}>
                      {v.gancho}
                    </span>
                    <span className="small mu" style={{ display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {v.legenda}
                    </span>
                    {pend && !em && (
                      <button type="button" className="btn2 sm" style={{ alignSelf: 'flex-start' }} disabled={pendente} onClick={() => fazer(() => escolherVersao(it.codigo, v.letra))}>
                        Usar a versão {v.letra}
                        {video && it.versaoNarrada && it.versaoNarrada !== v.letra ? ' (renarra · R$ 0,05)' : ''}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
        <label className="f">
          Legenda
          <textarea
            rows={6}
            value={texto}
            disabled={!pend || pendente}
            onChange={(e) => setLeg(juntarHashtags(e.target.value, tags))}
            onBlur={() => guardar(leg)}
            maxLength={MAX_LEGENDA_IG}
          />
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
          {tags.map((t, k) => (
            <span key={t + k} className="chip c-brand">
              #{t}
              {pend && (
                <button type="button" onClick={() => guardar(juntarHashtags(texto, tags.filter((_, j) => j !== k)))} aria-label={`Remover #${t}`} style={{ border: 0, background: 'transparent', color: 'inherit', cursor: 'pointer', padding: 0 }}>
                  ×
                </button>
              )}
            </span>
          ))}
          {pend && (
            <input
              type="text"
              placeholder="+ hashtag"
              aria-label="Nova hashtag"
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                const v = tag.replace(/[#\s]/g, '');
                if (v) guardar(juntarHashtags(texto, [...tags, v]));
                setTag('');
              }}
              style={{ width: 120, height: 28, fontSize: 13, padding: '0 8px' }}
            />
          )}
          <span className="xs mu" style={{ marginLeft: 'auto' }}>
            {leg.length.toLocaleString('pt-BR')} / 2.200
          </span>
        </div>
        {pend && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn2 sm"
              disabled={pendente}
              onClick={() =>
                iniciar(async () => {
                  const r = await melhorarLegenda(leg, it.formato, it.codigo);
                  if (avisar(r.ok ? { ok: true, msg: 'Legenda melhorada.' } : r) && r.ok) guardar(r.legenda);
                })
              }
            >
              <Icone n="spark" s={15} />
              Melhorar com IA · R$ 0,01
            </button>
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
          <div className="box">
            <div style={{ alignItems: 'baseline' }}>
              <b>Avaliação</b>
              <span style={{ fontSize: 22, fontWeight: 700, color: it.nota != null && it.nota >= NOTA_MINIMA ? 'var(--ok)' : 'var(--mu)' }}>{nf(it.nota)}</span>
            </div>
            <div>
              <span>Nota mínima para seguir</span>
              <b>{NOTA_MINIMA}</b>
            </div>
            <div>
              <span>Reescritas automáticas</span>
              <b>até {MAX_REESCRITAS}</b>
            </div>
            <span className="xs mu">{it.comentarioRefazer ? 'Último pedido: ' + it.comentarioRefazer : it.problemasRubrica?.length ? 'Apontado: ' + it.problemasRubrica.join('; ') : 'Nota dada pelos critérios fixos da avaliação'}</span>
          </div>
          <div className="box">
            <div style={{ alignItems: 'baseline' }}>
              <b>Custo do item</b>
              <span style={{ fontSize: 22, fontWeight: 700 }}>{dinheiro(it.custo)}</span>
            </div>
            <div>
              <span>Reserva do formato</span>
              <span>{dinheiro(FMT[it.formato].est)}</span>
            </div>
            <div>
              <span>Refazer custa cerca de</span>
              <span>{dinheiro(FMT[it.formato].est)}</span>
            </div>
          </div>
        </div>
        {pend ? (
          <>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--ln)' }}>
              <b className="small">Pedir refação</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {MOTIVOS.map((r) => (
                  <button key={r} type="button" className={`pill${motivo === r ? ' on' : ''}`} onClick={() => setMotivo(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <input type="text" id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ou descreva o que mudar" aria-label="Motivo da refação" style={{ flex: '1 1 220px' }} />
                <button
                  type="button"
                  className="btn2"
                  disabled={pendente}
                  onClick={() => {
                    if (!motivo.trim()) {
                      toast('Escolha um motivo ou escreva o que mudar.', { bad: true });
                      return document.getElementById('motivo')?.focus();
                    }
                    fazer(() => refazer({ codigo: it.codigo, motivo }), aoDecidir);
                  }}
                >
                  Refazer · ≈ {dinheiro(FMT[it.formato].est)}
                </button>
              </div>
            </div>
            <div className="apv">
              <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, color: 'var(--bi)' }}>
                Publicar
                <select value={modo} onChange={(e) => setModo(e.target.value as typeof modo)} style={{ width: 'auto' }}>
                  <option value="proximo">No próximo horário livre</option>
                  <option value="agora">Agora</option>
                  <option value="data">Escolher data e hora</option>
                </select>
              </label>
              {modo === 'data' && <input type="datetime-local" id="quando" value={quando} onChange={(e) => setQuando(e.target.value)} aria-label="Data e hora da publicação" style={{ width: 'auto' }} />}
              <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                <button type="button" className="btn2" disabled={pendente} onClick={excluir} style={{ minHeight: 46, padding: '0 12px', color: 'var(--bad)' }}>
                  Reprovar e excluir
                </button>
                <button type="button" id="btn-aprovar" className="btn" disabled={pendente || (!!it.versoes?.length && !it.versaoEscolhida)} title={it.versoes?.length && !it.versaoEscolhida ? 'Escolha a versão A ou B antes' : undefined} onClick={decidirAprovar} style={{ minHeight: 46, padding: '0 20px' }}>
                  {pendente ? <span className="spin" /> : <Icone n="check" s={16} />}
                  Aprovar
                </button>
              </div>
            </div>
          </>
        ) : s.gerando ? (
          <div className="apv">
            <span className="spin" style={{ color: 'var(--bi)' }} />
            <span className="small" style={{ color: 'var(--bi)', fontWeight: 600 }}>
              {s.rotulo}… o valor reservado vira custo real quando terminar.
            </span>
          </div>
        ) : (
          <div className="apv">
            <span className="small" style={{ flex: 1, color: 'var(--bi)', fontWeight: 600 }}>
              {it.status === 'PUBLICADO' ? 'Publicado no Instagram.' : it.status === 'ERRO' ? 'Parou com erro.' : s.grupo === 'agendado' ? s.rotulo.replace(' · ', ' para ') + '.' : s.rotulo + '.'}
            </span>
            {(it.status === 'ERRO' || it.tkEstado === 'erro') && (
              <button type="button" className="btn" disabled={pendente} onClick={() => fazer(() => tentarItemDeNovo(it.codigo))}>
                {it.status === 'ERRO' ? 'Tentar de novo' : 'Tentar o TikTok de novo'}
              </button>
            )}
            {(it.status === 'AGENDADO' || it.status === 'APROVADO') && (
              <>
                <button type="button" className="btn2" disabled={pendente} onClick={() => setData(true)}>
                  Escolher data
                </button>
                <button type="button" className="btn2" disabled={pendente} onClick={() => fazer(() => voltarParaFila(it.codigo), aoDecidir)}>
                  Voltar para a fila
                </button>
              </>
            )}
            {['AGENDADO', 'APROVADO', 'ERRO', 'DESCARTADO'].includes(it.status) && (
              <button type="button" className="btn2" disabled={pendente} onClick={excluir} style={{ color: 'var(--bad)' }}>
                Excluir
              </button>
            )}
          </div>
        )}
      </div>
      <EscolherData item={data ? it : null} onFechar={() => setData(false)} />
    </article>
  );
}
