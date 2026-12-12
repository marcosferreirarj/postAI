'use client';

/** Piloto automático: presets, blocos de ajuste (sobe a versão e vira Personalizado), calibragem da nota e histórico. */

import { useState, useTransition, type ReactNode } from 'react';
import { NOMES_PRESET, type Autonomia, type CategoriaComentario, type NomePreset } from '@/lib/autonomia';
import type { AcaoAuto } from '@/lib/dados';
import type { Fila } from '@/lib/tipos';
import { aplicarPresetAcao, desfazerAcao, salvarAutonomia } from '../acoesPiloto';
import { avisar } from '../Avisos';
import { fdata } from '../ui';

const CATEGORIAS: [CategoriaComentario, string][] = [
  ['elogio', 'Elogio'],
  ['pergunta', 'Pergunta simples'],
  ['preco', 'Preço ou compra'],
  ['reclamacao', 'Reclamação'],
  ['sensivel', 'Assunto sensível'],
  ['spam', 'Spam ou ofensa'],
];
const TIPO: Record<string, string> = { aprovacao: 'Aprovação', escolhaVersao: 'Escolha de versão', resposta: 'Resposta', ocultarComentario: 'Comentário ocultado', remix: 'Remix', loteFallback: 'Lote', feriasDescarte: 'Férias' };

const Campo = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <label className="f" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
    <span className="small" style={{ fontWeight: 600 }}>
      {rotulo}
    </span>
    {children}
  </label>
);

export function Piloto({ inicial, acoes, notas, teto }: { inicial: Autonomia; acoes: AcaoAuto[]; notas: { fila: Fila; nota: number }[]; teto: number }) {
  const [c, setC] = useState(inicial);
  const [pendente, iniciar] = useTransition();
  const mudou = JSON.stringify(c) !== JSON.stringify(inicial);
  const ap = c.aprovacaoAuto;
  const setAp = (f: Fila, campo: string, v: unknown) => setC({ ...c, aprovacaoAuto: { ...ap, [f]: { ...ap[f], [campo]: v } } });
  const r = c.respostas;
  const setR = (campo: string, v: unknown) => setC({ ...c, respostas: { ...r, [campo]: v } });
  const salvar = () => iniciar(async () => void avisar(await salvarAutonomia(c)));

  return (
    <>
      <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 16 }} aria-label="Nível de autonomia">
        {(Object.keys(NOMES_PRESET) as NomePreset[]).map((n) => {
          const on = inicial.preset === n;
          return (
            <button
              key={n}
              type="button"
              className="card pad"
              disabled={pendente || on}
              aria-pressed={on}
              onClick={() => iniciar(async () => void avisar(await aplicarPresetAcao(n)))}
              style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 8, cursor: on ? 'default' : 'pointer', borderColor: on ? 'var(--btn)' : undefined, borderWidth: on ? 2 : undefined }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b style={{ fontSize: 16 }}>{NOMES_PRESET[n].nome}</b>
                {on && <span className="chip c-brand">Em uso</span>}
              </span>
              <span className="small mu">{NOMES_PRESET[n].descricao}</span>
            </button>
          );
        })}
      </section>
      {inicial.preset === 'personalizado' && (
        <div className="small" style={{ padding: '10px 14px', borderRadius: 10, background: 'var(--vis)', color: 'var(--vi)' }}>
          <b>Personalizado:</b> os ajustes abaixo não batem com nenhum preset. Escolher um preset sobrescreve as regras de versão, aprovação e respostas.
        </div>
      )}

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: '2 1 560px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Duas versões do texto</h2>
            <p className="small mu" style={{ margin: 0 }}>
              O roteiro escreve A e B com ângulos diferentes e a rubrica dá nota às duas (cerca de R$ 0,01 a mais por item).
            </p>
            <Campo rotulo="Modo">
              <select value={c.duasVersoes.modo} onChange={(e) => setC({ ...c, duasVersoes: { modo: e.target.value as Autonomia['duasVersoes']['modo'] } })}>
                <option value="desligado">Desligado (uma versão só)</option>
                <option value="escolher">Eu escolho (aprovar fica bloqueado até a escolha)</option>
                <option value="ia">A IA escolhe a de maior nota (dá para trocar)</option>
              </select>
            </Campo>
          </section>

          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <h2>Aprovação automática</h2>
            {(['post', 'video'] as const).map((f) => (
              <div key={f} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end', paddingBottom: 12, borderBottom: '1px solid var(--ln)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, flex: '1 1 160px', fontWeight: 600 }}>
                  <input type="checkbox" checked={ap[f].ligada} onChange={(e) => setAp(f, 'ligada', e.target.checked)} />
                  {f === 'post' ? 'Posts' : 'Vídeos'}
                </label>
                <Campo rotulo="Nota mínima">
                  <input type="number" min={7} max={10} step={0.1} value={ap[f].notaMinima} onChange={(e) => setAp(f, 'notaMinima', Number(e.target.value))} style={{ width: 100 }} />
                </Campo>
                <Campo rotulo="Ação">
                  <select value={ap[f].acao} onChange={(e) => setAp(f, 'acao', e.target.value)}>
                    <option value="agendar">Agendar no próximo horário</option>
                    <option value="publicar">Publicar assim que pronto</option>
                  </select>
                </Campo>
                <Campo rotulo="Máximo por dia">
                  <input type="number" min={1} max={200} value={ap.limiteDiario[f]} onChange={(e) => setC({ ...c, aprovacaoAuto: { ...ap, limiteDiario: { ...ap.limiteDiario, [f]: Number(e.target.value) } } })} style={{ width: 100 }} />
                </Campo>
              </div>
            ))}
            <Campo rotulo="Janela para vetar (publicar)">
              <select value={ap.janelaVetoH} onChange={(e) => setC({ ...c, aprovacaoAuto: { ...ap, janelaVetoH: Number(e.target.value) } })}>
                <option value={0}>Sem janela</option>
                <option value={2}>2 horas</option>
                <option value={6}>6 horas</option>
                <option value={12}>12 horas</option>
              </select>
            </Campo>
            <span className="xs mu">Com janela, o item aprovado sozinho espera esse tempo antes de publicar. Para vetar: botão Vetar ou responda V 12 no WhatsApp. Item que você mandou refazer nunca é aprovado sozinho.</span>
          </section>

          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Respostas a comentários</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Campo rotulo="Modo">
                <select value={r.modo} onChange={(e) => setR('modo', e.target.value)}>
                  <option value="desligado">Desligado (não lê comentários)</option>
                  <option value="sugerir">Sugerir (você publica)</option>
                  <option value="auto">Automático pelas regras</option>
                </select>
              </Campo>
              <Campo rotulo="Respostas por dia">
                <input type="number" min={1} max={200} value={r.limiteDia} onChange={(e) => setR('limiteDia', Number(e.target.value))} style={{ width: 100 }} />
              </Campo>
              <Campo rotulo="Máx. de caracteres">
                <input type="number" min={50} max={2200} value={r.maxCaracteres} onChange={(e) => setR('maxCaracteres', Number(e.target.value))} style={{ width: 110 }} />
              </Campo>
              <Campo rotulo="Spam e ofensa">
                <select value={r.spam} onChange={(e) => setR('spam', e.target.value)}>
                  <option value="ocultar">Ocultar</option>
                  <option value="ignorar">Ignorar</option>
                  <option value="avisar">Avisar no sino</option>
                </select>
              </Campo>
              <Campo rotulo="Sublimite do mês (R$, vazio = sem)">
                <input
                  type="number"
                  min={0}
                  max={teto}
                  step={0.5}
                  value={r.sublimiteMes ?? ''}
                  placeholder="sem sublimite"
                  onChange={(e) => setR('sublimiteMes', e.target.value === '' ? null : Number(e.target.value))}
                  style={{ width: 140 }}
                />
              </Campo>
            </div>
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <legend className="small" style={{ fontWeight: 600, marginBottom: 6 }}>
                Responde sozinha
              </legend>
              {CATEGORIAS.map(([k, l]) => (
                <label key={k} className="chip" style={{ display: 'flex', gap: 6, alignItems: 'center', opacity: r.categoriasNunca.includes(k) ? 0.5 : 1 }}>
                  <input
                    type="checkbox"
                    disabled={r.categoriasNunca.includes(k)}
                    checked={r.categoriasAuto.includes(k)}
                    onChange={(e) => setR('categoriasAuto', e.target.checked ? [...r.categoriasAuto, k] : r.categoriasAuto.filter((x) => x !== k))}
                  />
                  {l}
                </label>
              ))}
            </fieldset>
            <span className="xs mu">Preço, reclamação e assunto sensível nunca são respondidos sozinhos: vão para "Precisa de você".</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input type="checkbox" checked={r.silencio.ligado} onChange={(e) => setR('silencio', { ...r.silencio, ligado: e.target.checked })} />
                Horário silencioso
              </label>
              <Campo rotulo="De">
                <input type="time" value={r.silencio.de} onChange={(e) => setR('silencio', { ...r.silencio, de: e.target.value })} />
              </Campo>
              <Campo rotulo="Até">
                <input type="time" value={r.silencio.ate} onChange={(e) => setR('silencio', { ...r.silencio, ate: e.target.value })} />
              </Campo>
            </div>
            <Campo rotulo="Palavras proibidas na resposta (separadas por vírgula)">
              <input
                type="text"
                value={r.proibidas.join(', ')}
                onChange={(e) =>
                  setR(
                    'proibidas',
                    e.target.value
                      .split(',')
                      .map((x) => x.trim())
                      .filter(Boolean),
                  )
                }
              />
            </Campo>
          </section>

          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Remix dos campeões e modo econômico</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <input type="checkbox" checked={c.remix.ligado} onChange={(e) => setC({ ...c, remix: { ...c.remix, ligado: e.target.checked } })} />
                Remix na agenda
              </label>
              <Campo rotulo="A cada N vagas">
                <input type="number" min={2} max={50} value={c.remix.aCada} onChange={(e) => setC({ ...c, remix: { ...c.remix, aCada: Number(e.target.value) } })} style={{ width: 90 }} />
              </Campo>
              <Campo rotulo="Campeão por">
                <select value={c.remix.criterio} onChange={(e) => setC({ ...c, remix: { ...c.remix, criterio: e.target.value as Autonomia['remix']['criterio'] } })}>
                  <option value="salvamentos">Salvamentos</option>
                  <option value="alcance">Alcance</option>
                  <option value="engajamento">Engajamento</option>
                  <option value="custo">Custo por resultado</option>
                </select>
              </Campo>
              <Campo rotulo="Mesmo post de novo após (dias)">
                <input type="number" min={1} max={365} value={c.remix.intervaloMinDias} onChange={(e) => setC({ ...c, remix: { ...c.remix, intervaloMinDias: Number(e.target.value) } })} style={{ width: 90 }} />
              </Campo>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <input type="checkbox" checked={c.lote.ligado} onChange={(e) => setC({ ...c, lote: { ...c.lote, ligado: e.target.checked } })} />
                Modo econômico (lote)
              </label>
              <Campo rotulo="Imagens da noite às">
                <input type="time" value={c.lote.hora} onChange={(e) => setC({ ...c, lote: { ...c.lote, hora: e.target.value } })} />
              </Campo>
              <span className="xs mu" style={{ flex: '1 1 240px' }}>
                Textos e narração dos itens da agenda pela fila flexível (metade do preço, até 15 min a mais) e imagens em lote à noite (metade do preço, até 24 h). Itens do &quot;Gerar agora&quot; seguem no modo normal.
              </span>
            </div>
          </section>

          <div style={{ display: 'flex', gap: 10, position: 'sticky', bottom: 12 }}>
            <button type="button" className="btn" disabled={pendente || !mudou} onClick={salvar}>
              Salvar ajustes
            </button>
            <button type="button" className="btn2" disabled={pendente || !mudou} onClick={() => setC(inicial)}>
              Descartar
            </button>
            {mudou && <span className="small mu" style={{ alignSelf: 'center' }}>Alterações não salvas</span>}
          </div>
        </div>

        <aside style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          <Calibragem notas={notas} cfg={c} />
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <h2>Histórico de ações automáticas</h2>
            {acoes.length ? (
              acoes.map((a) => (
                <div key={a.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingBottom: 10, borderBottom: '1px solid var(--ln)', opacity: a.desfeitaEm ? 0.6 : 1 }}>
                  <span className="xs mu">
                    {fdata(a.em)} · {TIPO[a.tipo] ?? a.tipo} · {a.alvo.replace('itens/', '#')}
                  </span>
                  <span className="small">{a.detalhe}</span>
                  {a.desfeitaEm ? (
                    <span className="xs" style={{ color: 'var(--wa)' }}>
                      Desfeita {fdata(a.desfeitaEm)}
                    </span>
                  ) : (
                    a.desfazivel && (
                      <button type="button" className="btn2 sm" style={{ alignSelf: 'flex-start' }} disabled={pendente} onClick={() => iniciar(async () => void avisar(await desfazerAcao(a.id)))}>
                        Desfazer
                      </button>
                    )
                  )}
                </div>
              ))
            ) : (
              <span className="small mu">Nada ainda. Quando a IA decidir algo sozinha, aparece aqui.</span>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}

/** Quantos dos últimos itens teriam passado com a nota escolhida (começar em 8,5 e revisar depois de 2 semanas). */
function Calibragem({ notas, cfg }: { notas: { fila: Fila; nota: number }[]; cfg: Autonomia }) {
  const faixas = [6, 7, 8, 9, 10];
  const max = Math.max(1, ...faixas.map((f) => notas.filter((n) => Math.floor(n.nota) === f || (f === 10 && n.nota >= 10)).length));
  return (
    <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2>Calibragem</h2>
      {notas.length ? (
        <>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 90 }} role="img" aria-label="Distribuição das notas dos últimos itens">
            {faixas.map((f) => {
              const n = notas.filter((x) => (f === 10 ? x.nota >= 10 : Math.floor(x.nota) === f)).length;
              return (
                <div key={f} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
                  <span className="xs mu">{n}</span>
                  <i style={{ width: '100%', height: `${(n / max) * 60}px`, minHeight: 2, background: 'var(--btn)', borderRadius: 4 }} />
                  <span className="xs">{f === 6 ? '≤6' : f}</span>
                </div>
              );
            })}
          </div>
          {(['post', 'video'] as const).map((f) => {
            const daFila = notas.filter((n) => n.fila === f);
            const passam = daFila.filter((n) => n.nota >= cfg.aprovacaoAuto[f].notaMinima).length;
            return (
              <span key={f} className="small">
                {f === 'post' ? 'Posts' : 'Vídeos'}: {passam} de {daFila.length} teriam passado com nota ≥ {String(cfg.aprovacaoAuto[f].notaMinima).replace('.', ',')}.
              </span>
            );
          })}
        </>
      ) : (
        <span className="small mu">Sem itens com nota ainda.</span>
      )}
      <span className="xs mu">Recomendação: comece em 8,5 e revise depois de 2 semanas.</span>
    </section>
  );
}
