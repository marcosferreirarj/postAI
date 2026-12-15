import Link from 'next/link';
import { pode } from '@/lib/clientes';
import { exigirContexto } from '@/lib/contexto';
import { lerMetricas, lerPerfilCache } from '@/lib/dados';
import { FAIXAS, aprendizados, custoPorGrupo, custoPorResultado, engajamento, gradeHorarios, kpis, melhoresHorarios, serieAlcance, type Periodo } from '@/lib/metricas';
import { BotoesRemix } from '../ideias/Remix';
import { Cabecalho, DN, FMT, dinheiro, fdata } from '../ui';

const n = (v: number) => v.toLocaleString('pt-BR');
const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1).replace('.', ',')}%`);
const rs = (v: number | null) => (v === null ? '—' : dinheiro(v));

function Variacao({ v, pp }: { v: number | null; pp?: boolean }) {
  if (v === null || !Number.isFinite(v)) return <span className="small mu">sem período anterior</span>;
  const txt = pp ? `${(Math.abs(v) * 100).toFixed(1).replace('.', ',')} p.p.` : `${Math.round(Math.abs(v) * 100)}%`;
  return (
    <span className="small" style={{ color: v >= 0 ? 'var(--ok)' : 'var(--bad)', fontWeight: 600 }}>
      {v >= 0 ? '▲' : '▼'} {txt} vs. período anterior
    </span>
  );
}

export default async function Resultados({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const p: Periodo = (await searchParams).p === '7' ? 7 : 30;
  const [perfil, { posts, conta, pares }] = await Promise.all([lerPerfilCache(), lerMetricas(2 * p)]);
  const custos = pode((await exigirContexto()).cliente, 'custos');
  const k = kpis(posts, conta, p);
  const serie = conta ? serieAlcance(conta, p) : [];
  const maxSerie = Math.max(1, ...serie.map((s) => s.valor));
  const grade = conta?.online ? gradeHorarios(conta.online) : null;
  const tabela = [...k.posts].sort((a, b) => (b.metricas.reach ?? 0) - (a.metricas.reach ?? 0));
  const licoes = aprendizados(k.posts);
  const cpr = custoPorResultado(k.posts);
  const porFormato = custoPorGrupo(k.posts, (x) => FMT[x.formato].n);
  const porTema = custoPorGrupo(k.posts, (x) => x.tema || 'Sem tema');

  return (
    <main>
      <Cabecalho titulo="Resultados" sub={conta ? `Últimos ${p} dias · coletado ${fdata(conta.coletadoEm)}` : 'Alcance, engajamento e melhores horários'}>
        <nav className="tabs" aria-label="Período">
          {([7, 30] as const).map((d) => (
            <Link key={d} href={`/resultados?p=${d}`} className={d === p ? 'on' : ''} aria-current={d === p ? 'page' : undefined}>
              {d} dias
            </Link>
          ))}
        </nav>
      </Cabecalho>

      {!perfil.tokenCifrado ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, padding: '12px 16px', borderRadius: 12, background: 'var(--was)', color: 'var(--wa)', fontSize: 14 }}>
          <span style={{ flex: '1 1 300px' }}>Os números aparecem depois que a conta do Instagram for conectada.</span>
          <Link className="btn sm" href="/configuracoes?aba=instagram">
            Conectar Instagram
          </Link>
        </div>
      ) : (
        !conta && (
          <div style={{ padding: '12px 16px', borderRadius: 12, background: 'var(--was)', color: 'var(--wa)', fontSize: 14 }}>
            Instagram conectado. A coleta roda uma vez por dia; os números aparecem depois da primeira.
          </div>
        )
      )}

      <section className="kp">
        <div className="card">
          <span className="small mu">Contas alcançadas</span>
          <span className="big">{k.alcance === null ? '—' : n(k.alcance)}</span>
          <Variacao v={k.alcanceVar} />
        </div>
        <div className="card">
          <span className="small mu">Engajamento médio</span>
          <span className="big">{pct(k.engajamento)}</span>
          <Variacao v={k.engajamento !== null && k.engajamentoAnt !== null ? k.engajamento - k.engajamentoAnt : null} pp />
        </div>
        <div className="card">
          <span className="small mu">Salvamentos</span>
          <span className="big">{n(k.salvos)}</span>
          <Variacao v={k.salvosAnt ? k.salvos / k.salvosAnt - 1 : null} />
        </div>
        <div className="card">
          <span className="small mu">Seguidores ganhos</span>
          <span className="big">{k.seguidores === null ? '—' : `+${n(k.seguidores)}`}</span>
          <span className="small mu">{k.seguidores === null || (custos && k.custoPorSeguidor === null) ? 'a Meta só informa com 100+ seguidores' : custos ? `custo de IA por seguidor: ${dinheiro(k.custoPorSeguidor!)}` : 'no período'}</span>
        </div>
      </section>

      <div className="row" style={{ alignItems: 'stretch' }}>
        <section className="card pad" style={{ flex: '2 1 520px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>Alcance por dia</h2>
          {serie.length ? (
            <>
              <div className="bars" role="img" aria-label={`Alcance diário dos últimos ${p} dias, máximo de ${n(maxSerie)} contas`}>
                {serie.map((s) => (
                  <i key={s.dia} title={`${s.dia.split('-').reverse().join('/')}: ${n(s.valor)} contas`} style={{ height: `${(s.valor / maxSerie) * 100}%` }} />
                ))}
              </div>
              <div className="xs mu" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>há {p} dias</span>
                <span>hoje</span>
              </div>
            </>
          ) : (
            <span className="small mu">Sem dados ainda.</span>
          )}
        </section>
        <section className="card pad" style={{ flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Melhores horários</h2>
          <p className="small mu" style={{ margin: 0 }}>
            Quando seus seguidores estão online (horário de São Paulo). Mais escuro é melhor.
          </p>
          {grade ? (
            <>
              <div className="heat" role="img" aria-label={`Melhores horários: ${melhoresHorarios(grade).join(', ')}`}>
                <span />
                {FAIXAS.map((h) => (
                  <span key={h}>{h}h</span>
                ))}
                {grade.map((linha, d) => [
                  <b key={`d${d}`}>{DN[d]}</b>,
                  ...linha.map((v, f) => <b key={`${d}-${f}`} style={{ background: `color-mix(in srgb, var(--blue) ${Math.round(8 + v * 87)}%, transparent)` }} />),
                ])}
              </div>
              <div className="small" style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--bs)', color: 'var(--bi)' }}>
                <b>Sugestão:</b> {melhoresHorarios(grade).join(', ')}.
              </div>
            </>
          ) : (
            <span className="small mu">A Meta só informa os horários quando a conta passa de 100 seguidores.</span>
          )}
        </section>
      </div>

      {custos && (
        <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <h2>Custo por resultado</h2>
            <p className="small mu" style={{ margin: '4px 0 0' }}>
              Custo de IA dos posts do período dividido pelo que eles trouxeram (soma dos custos ÷ soma dos resultados). Seguidores por post são parciais: a Meta só informa para alguns tipos de mídia, e um seguidor pode ter vindo de outra coisa.
            </p>
          </div>
          <div className="kp" style={{ margin: 0 }}>
            {(
              [
                ['Por mil alcançados', cpr.porMil],
                ['Por salvamento', cpr.porSalvamento],
                ['Por interação', cpr.porInteracao],
                ['Por seguidor ganho', cpr.porSeguidor],
              ] as const
            ).map(([rotulo, v]) => (
              <div key={rotulo} className="card">
                <span className="small mu">{rotulo}</span>
                <span className="big">{rs(v)}</span>
              </div>
            ))}
          </div>
          {k.posts.length > 0 && (
            <div className="row" style={{ alignItems: 'flex-start' }}>
              {(
                [
                  ['Por formato', porFormato],
                  ['Por tema', porTema],
                ] as const
              ).map(([rotulo, linhas]) => (
                <div key={rotulo} className="scroll" style={{ flex: '1 1 340px' }}>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">{rotulo}</th>
                        <th scope="col" className="num">Posts</th>
                        <th scope="col" className="num">Custo</th>
                        <th scope="col" className="num">R$/mil alc.</th>
                        <th scope="col" className="num">R$/salvo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((l) => (
                        <tr key={l.grupo}>
                          <th scope="row" style={{ fontWeight: 500 }}>{l.grupo}</th>
                          <td className="num">{l.n}</td>
                          <td className="num">{dinheiro(l.r.custo)}</td>
                          <td className="num">{rs(l.r.porMil)}</td>
                          <td className="num">{rs(l.r.porSalvamento)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="row">
        <section className="card pad" style={{ flex: '2 1 560px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Desempenho por post</h2>
          {tabela.length ? (
            <div className="scroll">
              <table style={{ minWidth: 760 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '40%' }}>Post</th>
                    <th scope="col" className="num">Alcance</th>
                    <th scope="col" className="num">Engaj.</th>
                    <th scope="col" className="num">Salvos</th>
                    {custos && (
                      <>
                        <th scope="col" className="num">Custo IA</th>
                        <th scope="col" className="num">R$/mil alc.</th>
                        <th scope="col" className="num">R$/salvo</th>
                      </>
                    )}
                    <th scope="col">
                      <span className="sr-only">Remix</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {tabela.map((t) => (
                    <tr key={t.id}>
                      <th scope="row" style={{ fontWeight: 500 }}>
                        <span className={`chip ${FMT[t.formato].cl}`}>{FMT[t.formato].n}</span> {t.legenda.split('\n')[0]!.slice(0, 70)}
                      </th>
                      <td className="num">{n(t.metricas.reach ?? 0)}</td>
                      <td className="num">{pct(engajamento([t]))}</td>
                      <td className="num">{n(t.metricas.saved ?? 0)}</td>
                      {custos && (
                        <>
                          <td className="num">{dinheiro(t.custo)}</td>
                          <td className="num">{rs(custoPorResultado([t]).porMil)}</td>
                          <td className="num">{rs(custoPorResultado([t]).porSalvamento)}</td>
                        </>
                      )}
                      <td>
                        <BotoesRemix id={t.id} formato={t.formato} pode={{ ok: true }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <span className="small mu">Nenhum post publicado com métricas nos últimos {p} dias.</span>
          )}
        </section>
        <section className="card pad" style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>O que a IA aprendeu</h2>
          <p className="small mu" style={{ margin: 0 }}>
            Engajamento de cada formato comparado à média do perfil no período. O roteiro já usa os posts que mais salvam e compartilham.
          </p>
          {licoes.length ? (
            licoes.map((l) => (
              <div key={l.formato} style={{ display: 'flex', gap: 10 }}>
                <b style={{ color: l.razao >= 1 ? 'var(--ok)' : 'var(--bad)' }}>{l.razao >= 1 ? '+' : '−'}</b>
                {l.razao >= 1
                  ? `${FMT[l.formato].n} engaja ${l.razao.toFixed(1).replace('.', ',')}× a média.`
                  : `${FMT[l.formato].n} engaja ${Math.round((1 - l.razao) * 100)}% abaixo da média.`}
              </div>
            ))
          ) : (
            <span className="small mu">Ainda sem diferença clara: precisa de 2 ou mais posts de um formato no período.</span>
          )}
        </section>
      </div>

      {pares.length > 0 && (
        <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2>Original × remix</h2>
          <p className="small mu" style={{ margin: 0 }}>
            Mesma métrica, nas primeiras 72 h de cada um quando já medidas (senão, as métricas mais recentes, marcadas com *).
          </p>
          <div className="scroll">
            <table style={{ minWidth: 640 }}>
              <thead>
                <tr>
                  <th scope="col" style={{ width: '40%' }}>Post</th>
                  <th scope="col" className="num">Alcance</th>
                  <th scope="col" className="num">Salvos</th>
                  <th scope="col" className="num">Engaj.</th>
                  {custos && <th scope="col" className="num">Custo IA</th>}
                </tr>
              </thead>
              <tbody>
                {pares.flatMap(({ original: o, remix: r }) =>
                  [
                    ['Original', o],
                    ['Remix', r],
                  ].map(([rotulo, x]) => {
                    const post = x as typeof o;
                    const m = post.metricas72h ?? post.metricas;
                    const marca = post.metricas72h ? '' : '*';
                    return (
                      <tr key={`${r.id}-${rotulo}`}>
                        <th scope="row" style={{ fontWeight: 500 }}>
                          <span className="chip">{rotulo as string}</span> #{post.codigo} {post.legenda.split('\n')[0]!.slice(0, 60)}
                        </th>
                        <td className="num">{n(m.reach ?? 0)}{marca}</td>
                        <td className="num">{n(m.saved ?? 0)}{marca}</td>
                        <td className="num">{m.reach ? pct((m.total_interactions ?? 0) / m.reach) : '—'}</td>
                        {custos && <td className="num">{dinheiro(post.custo)}</td>}
                      </tr>
                    );
                  }),
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  );
}
