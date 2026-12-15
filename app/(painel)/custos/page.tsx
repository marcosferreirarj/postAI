import { exigirContexto } from '@/lib/contexto';
import { custoMedioPorFormato, lerAutonomiaCache, lerConfigNotificacoes, lerMesCache, lerOrcamentoCache, listarCatalogo } from '@/lib/dados';
import { PAUSA } from '@/lib/orcamento';
import { FORMATOS } from '@/lib/tipos';
import { criarPreco, excluirPreco, semearCatalogoPadrao } from '../acoes';
import { ControleGastos } from '../agendas/Agendas';
import { Cabecalho, FMT, Icone, dinheiro } from '../ui';

const num = (v: number) => (v ? `R$ ${String(v).replace('.', ',')}` : '—');

export default async function Custos() {
  await exigirContexto('custos');
  const [precos, medias, { mes }, orc, notif, auto] = await Promise.all([listarCatalogo(), custoMedioPorFormato(), lerMesCache(), lerOrcamentoCache(), lerConfigNotificacoes(), lerAutonomiaCache()]);
  const respostas = mes.categorias?.respostas ?? 0;
  const sub = auto.respostas.sublimiteMes;
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const virada = precos.map((p) => p.validoDe).filter((d) => d > hoje).sort()[0];
  const dias = virada ? Math.round((Date.parse(virada) - Date.parse(hoje)) / 86_400_000) : 0;

  return (
    <main>
      <Cabecalho titulo="Custos" sub="Teto do mês, alertas e preços por modelo · valores em R$" />
      <section className="kp">
        <div className="card">
          <span className="small mu">Gasto real no mês</span>
          <span className="big">{dinheiro(mes.real)}</span>
          <span className="small mu">de {dinheiro(orc.teto)} de teto</span>
        </div>
        <div className="card">
          <span className="small mu">Reservado para itens em geração</span>
          <span className="big">{dinheiro(mes.reservado)}</span>
          <span className="small mu">volta o que sobrar no fim de cada item</span>
        </div>
        <div className="card">
          <span className="small mu">Ainda cabe antes da pausa</span>
          <span className="big">{dinheiro(Math.max(0, orc.teto * PAUSA - mes.real - mes.reservado))}</span>
          <span className="small mu">a geração pausa em {dinheiro(orc.teto * PAUSA)}</span>
        </div>
        <div className="card">
          <span className="small mu">Comentários (classificar e responder)</span>
          <span className="big">{dinheiro(respostas)}</span>
          <span className="small mu">{sub === null ? 'sem sublimite: vale só o teto do mês' : `sublimite de ${dinheiro(sub)} (${Math.round((respostas / sub) * 100)}%)`}</span>
        </div>
        <div className="card">
          <span className="small mu">Economia do mês com o modo econômico</span>
          <span className="big">{dinheiro(mes.economiaLote ?? 0)}</span>
          <span className="small mu">{auto.lote.ligado ? `Flex no texto e lote das imagens às ${auto.lote.hora}` : 'desligado (Piloto automático)'}</span>
        </div>
      </section>
      <div className="row">
        <div style={{ flex: '999 1 560px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Quanto custa cada formato</h2>
            <div className="scroll">
              <table style={{ minWidth: 480 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '34%' }}>
                      Formato
                    </th>
                    <th scope="col" className="num" style={{ width: '33%' }}>
                      Reserva por item
                    </th>
                    <th scope="col" className="num" style={{ width: '33%' }}>
                      Média real
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {FORMATOS.map((f) => (
                    <tr key={f}>
                      <th scope="row" style={{ fontWeight: 500 }}>
                        {FMT[f].n}
                      </th>
                      <td className="num">{dinheiro(FMT[f].est)}</td>
                      <td className="num">
                        {medias[f] ? (
                          <>
                            {dinheiro(medias[f].media)} <span className="mu">({medias[f].itens})</span>
                          </>
                        ) : (
                          <span className="mu">sem itens</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="xs mu" style={{ margin: 0 }}>
              A média real soma tudo o que cada item gastou nos últimos 90 dias, inclusive refações.
            </p>
          </section>
          <section className="card pad" id="precos" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Preços por modelo</h2>
            <p className="small mu" style={{ margin: 0 }}>
              R$ por 1 milhão de tokens (ou por unidade), convertidos do preço do Google em dólar. É daqui que sai o custo real de cada chamada.
            </p>
            {precos.length === 0 ? (
              <form action={semearCatalogoPadrao} style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <span className="small" style={{ flex: 1 }}>
                  Catálogo vazio. Carrega os preços conferidos em 10/12/2026, com a virada de 01/01/2027.
                </span>
                <button className="btn">Carregar preços padrão</button>
              </form>
            ) : (
              <div className="scroll">
                <table style={{ minWidth: 640 }}>
                  <thead>
                    <tr>
                      <th scope="col">Modelo</th>
                      <th scope="col">Etapa</th>
                      <th scope="col" className="num">
                        Entrada
                      </th>
                      <th scope="col" className="num">
                        Saída
                      </th>
                      <th scope="col" className="num">
                        Unidade
                      </th>
                      <th scope="col">Vigência</th>
                      <th scope="col">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {precos.map((p) => (
                      <tr key={p.id}>
                        <td>{p.modelo}</td>
                        <td>{p.etapa}</td>
                        <td className="num">{num(p.entradaPorMilhao)}</td>
                        <td className="num">{num(p.saidaPorMilhao)}</td>
                        <td className="num">{num(p.porUnidade)}</td>
                        <td>
                          {p.validoDe} → {p.validoAte ?? 'sem fim'}
                        </td>
                        <td>
                          <form action={excluirPreco}>
                            <input type="hidden" name="id" value={p.id} />
                            <button className="btn2 sm ico" style={{ width: 34 }} aria-label={`Apagar preço ${p.modelo} ${p.etapa}`}>
                              <Icone n="x" s={15} />
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <details>
              <summary className="small" style={{ cursor: 'pointer', fontWeight: 600, color: 'var(--bi)' }}>
                + Novo preço
              </summary>
              <form action={criarPreco} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12, marginTop: 12 }}>
                <label className="f">
                  Modelo
                  <input name="modelo" type="text" required />
                </label>
                <label className="f">
                  Etapa
                  <input name="etapa" type="text" required />
                </label>
                <label className="f">
                  Entrada / 1M
                  <input name="entrada" type="text" inputMode="decimal" />
                </label>
                <label className="f">
                  Saída / 1M
                  <input name="saida" type="text" inputMode="decimal" />
                </label>
                <label className="f">
                  Por unidade
                  <input name="unidade" type="text" inputMode="decimal" />
                </label>
                <label className="f">
                  Válido de
                  <input name="validoDe" type="date" required />
                </label>
                <label className="f">
                  Válido até
                  <input name="validoAte" type="date" />
                </label>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  <button className="btn">Adicionar</button>
                </div>
              </form>
            </details>
          </section>
        </div>
        <aside style={{ flex: '1 1 320px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 18 }}>
          <ControleGastos orc={orc} real={mes.real} reservado={mes.reservado} pausadas={mes.pausadas ?? []} email={!!notif.email} />
          {virada && (
            <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10, borderColor: 'var(--wa)' }}>
              <span className="chip c-warn" style={{ alignSelf: 'flex-start' }}>
                Em {dias} dia{dias === 1 ? '' : 's'}
              </span>
              <h2 style={{ fontSize: 16 }}>
                Preços mudam em {virada.slice(8, 10)}/{virada.slice(5, 7)}/{virada.slice(0, 4)}
              </h2>
              <p className="small mu" style={{ margin: 0 }}>
                Confira se os novos preços já estão no catálogo, porque a reserva de cada item depende deles.
              </p>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
