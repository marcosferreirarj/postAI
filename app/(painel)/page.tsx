import Link from 'next/link';
import { proximaVaga } from '@/lib/agenda';
import { atividadeDeHoje, contarComentariosPendentes, custosDosItens, lerAutonomiaCache, lerMesCache, listarAcoesAuto, lerOrcamentoCache, lerPerfilCache, lerUsoCache, listarAgendas, listarItens, listarTemasCache } from '@/lib/dados';
import { pode } from '@/lib/clientes';
import { exigirContexto } from '@/lib/contexto';
import { estadoInstancia } from '@/lib/evolutionPainel';
import { linksDoItem } from '@/lib/midiaPainel';
import { NOMES_PRESET } from '@/lib/autonomia';
import { ESTIMATIVA_POR_FORMATO, PAUSA } from '@/lib/orcamento';
import { conferirSaude } from '@/lib/saude';
import { aprovar } from './acoes';
import { BotaoAcao } from './Botoes';
import { BotaoBusca, BotaoGerar } from './Casca';
import { Cabecalho, ChipCusto, ChipFormato, ChipNota, ChipStatus, Icone, MES, Miniatura, dinheiro, fdata, fhora, situacao, titulo } from './ui';

const DIA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/** Estado do WhatsApp sem prender a página se a Evolution demorar. */
const estadoWhats = () => Promise.race([estadoInstancia(), new Promise<{ estado: string }>((r) => setTimeout(() => r({ estado: 'sem resposta' }), 4000))]);

export default async function Inicio() {
  const { cliente } = await exigirContexto();
  const dono = !cliente.limites;
  const [itens, perfil, { mes }, orc, temas, agendas, saude, whats, autonomia, acoes, comentarios, uso] = await Promise.all([
    listarItens(100),
    lerPerfilCache(),
    lerMesCache(),
    lerOrcamentoCache(),
    listarTemasCache(),
    listarAgendas(),
    dono ? conferirSaude() : null,
    dono ? estadoWhats() : null,
    lerAutonomiaCache(),
    listarAcoesAuto(20),
    contarComentariosPendentes(),
    lerUsoCache(),
  ]);
  const hojeSp = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const acoesHoje = acoes.filter((a) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(a.em)) === hojeSp);
  const escolher = itens.filter((i) => i.status === 'PENDENTE_APROVACAO' && i.versoes?.length && !i.versaoEscolhida).length;
  const pend = itens.filter((i) => i.status === 'PENDENTE_APROVACAO');
  const ger = itens.filter((i) => situacao(i).grupo === 'gerando');
  const [custos, atividade, midias] = await Promise.all([
    custosDosItens(pend.slice(0, 4).map((i) => i.id)),
    atividadeDeHoje(itens),
    Promise.all([...ger, ...pend.slice(0, 4)].map((i) => linksDoItem(i.arquivos))),
  ]);
  const thumb = (k: number) => midias[k]?.[0];

  const proc = saude?.firestore.ok && 'processador' in saude.firestore ? (saude.firestore.processador as { vistoEm?: string; ffmpeg?: string; whisper?: string } | null) : null;
  const vistoMin = proc?.vistoEm ? Math.round((Date.now() - Date.parse(proc.vistoEm)) / 60_000) : null;
  const procOk = vistoMin !== null && vistoMin < 5;
  const waOk = whats?.estado === 'open';
  const passosDono: [string, boolean, string][] = [
    ['Painel e processador no ar', procOk, '/'],
    ['Conectar o Instagram', !!perfil.tokenCifrado, '/configuracoes?aba=instagram'],
    ['Cadastrar seu WhatsApp', !!perfil.numeroWhatsapp, '/configuracoes?aba=whatsapp'],
    ['Ler o QR do WhatsApp', waOk, '/configuracoes?aba=whatsapp'],
    ['Criar um tema e uma agenda', temas.length > 0 && agendas.length > 0, temas.length ? '/agendas' : '/ideias?aba=temas'],
  ];
  const passos: [string, boolean, string][] = dono
    ? passosDono
    : [
        ['Contar sobre o negócio', !!perfil.sobreNegocio?.trim(), '/configuracoes?aba=tom'],
        ['Enviar o logo e as cores', !!perfil.logoMime, '/configuracoes?aba=marca'],
        ['Conectar o Instagram', !!perfil.tokenCifrado, '/configuracoes?aba=instagram'],
        ['Cadastrar seu WhatsApp', !!perfil.numeroWhatsapp, '/configuracoes?aba=whatsapp'],
        ['Criar o primeiro post', itens.length > 0, '/ideias'],
      ];
  const feitos = passos.filter((s) => s[1]).length;

  const agora = new Date();
  const livre = Math.max(0, orc.teto * PAUSA - mes.real - mes.reservado);
  const prox = itens.filter((i) => i.status === 'AGENDADO' && i.agendadoPara && i.agendadoPara > agora.toISOString()).sort((a, b) => a.agendadoPara!.localeCompare(b.agendadoPara!))[0];
  const ocupados = new Set(itens.map((i) => i.agendadoPara).filter((x): x is string => !!x));
  const vaga = proximaVaga(agendas, 'post', ocupados, agora) ?? proximaVaga(agendas, 'video', ocupados, agora);
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', weekday: 'short', day: 'numeric', month: 'numeric' }).formatToParts(agora);
  const parte = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  const hoje = `${DIA[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parte('weekday'))]}, ${parte('day')} de ${MES[Number(parte('month')) - 1]}`;

  return (
    <main>
      <Cabecalho titulo="Início" sub={hoje}>
        <BotaoBusca />
        <BotaoGerar />
      </Cabecalho>

      {feitos < 5 ? (
        <section className="card pad" style={{ display: 'flex', flexWrap: 'wrap', gap: '20px 32px', alignItems: 'center' }}>
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span className="chip c-warn" style={{ alignSelf: 'flex-start' }}>
              Configuração {feitos} de 5
            </span>
            <h2 style={{ fontSize: 18 }}>Falta pouco para o postAI publicar sozinho</h2>
            <p className="small mu" style={{ margin: 0 }}>
              {dono ? 'Sem o token do Instagram nada é publicado. Sem o WhatsApp, a aprovação fica só aqui no painel.' : 'Faça na ordem que preferir. Sem o Instagram nada é publicado; com o WhatsApp, você aprova cada post pela conversa.'}
            </p>
            <div className="bar" style={{ height: 6 }}>
              <i style={{ width: `${feitos * 20}%` }} />
            </div>
          </div>
          <ol style={{ flex: '2 1 420px', margin: 0, padding: 0, listStyle: 'none', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: 8 }}>
            {passos.map(([t, ok, href]) =>
              ok ? (
                <li key={t} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, background: 'var(--oks)', color: 'var(--ok)', fontSize: 14, fontWeight: 500 }}>
                  <Icone n="check" />
                  {t}
                </li>
              ) : (
                <li key={t} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderRadius: 10, border: '1px solid var(--ln)', fontSize: 14 }}>
                  <span style={{ width: 16, height: 16, borderRadius: 8, border: '2px solid var(--mu)', flex: 'none' }} />
                  <span style={{ flex: 1 }}>{t}</span>
                  {href !== '/' && (
                    <Link className="btn2 sm" href={href}>
                      Fazer
                    </Link>
                  )}
                </li>
              ),
            )}
          </ol>
        </section>
      ) : (
        <section className="card pad" style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--oks)', color: 'var(--ok)', borderColor: 'transparent' }}>
          <Icone n="check" />
          <b>Tudo conectado. O postAI já cria, pede sua aprovação e publica sozinho.</b>
        </section>
      )}

      <section className="kp">
        <div className="card">
          <span className="small mu">Aguardando você</span>
          <span className="big">{pend.length}</span>
          <Link href="/aprovacoes" className="small" style={{ fontWeight: 600 }}>
            Revisar fila →
          </Link>
        </div>
        {cliente.limites ? (
          <div className="card">
            <span className="small mu">Posts usados no mês</span>
            <span className="big">
              {uso.post + uso.video}{' '}
              <span style={{ fontSize: 15, fontWeight: 500 }} className="mu">
                / {cliente.limites.posts + cliente.limites.reels}
              </span>
            </span>
            <Link href="/uso" className="small" style={{ fontWeight: 600 }}>
              Ver o uso →
            </Link>
          </div>
        ) : (
          <div className="card">
            <span className="small mu">Gasto do mês</span>
            <span className="big">
              {dinheiro(mes.real)}{' '}
              <span style={{ fontSize: 15, fontWeight: 500 }} className="mu">
                / {dinheiro(orc.teto).replace('R$ ', '')}
              </span>
            </span>
            <div className="bar" role="progressbar" aria-label="Gasto do mês" aria-valuenow={Math.round((mes.real / orc.teto) * 100)} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ width: `${Math.min(100, (mes.real / orc.teto) * 100)}%` }} />
              <b style={{ left: '95%' }} title="Pausa" />
            </div>
            <span className="xs mu">
              Reservado {dinheiro(mes.reservado)} · pausa em {dinheiro(orc.teto * PAUSA)}
            </span>
          </div>
        )}
        <div className="card">
          <span className="small mu">Próxima publicação</span>
          {prox ? (
            <>
              <span style={{ fontSize: 18, fontWeight: 600 }}>{fdata(prox.agendadoPara)}</span>
              <span className="xs mu">
                #{prox.codigo} {titulo(prox)}
              </span>
            </>
          ) : vaga ? (
            <>
              <span style={{ fontSize: 18, fontWeight: 600 }}>{fdata(vaga)}</span>
              <span className="xs mu">Horário livre da agenda</span>
            </>
          ) : (
            <>
              <span style={{ fontSize: 18, fontWeight: 600 }}>Nenhuma agenda ativa</span>
              <Link href="/agendas" className="small" style={{ fontWeight: 600 }}>
                Criar agenda →
              </Link>
            </>
          )}
        </div>
        <div className="card">
          <span className="small mu">Ainda cabe no mês</span>
          <span style={{ fontSize: 18, fontWeight: 600 }}>
            {cliente.limites
              ? `${Math.max(0, cliente.limites.posts - uso.post)} posts e ${Math.max(0, cliente.limites.reels - uso.video)} Reels`
              : `≈ ${Math.floor(livre / ESTIMATIVA_POR_FORMATO.reel_hibrido)} Reels ou ${Math.floor(livre / ESTIMATIVA_POR_FORMATO.carrossel)} carrosséis`}
          </span>
          <span className="xs mu">{cliente.limites ? 'Do seu plano, até a virada do mês' : 'Pela reserva estimada de cada formato'}</span>
        </div>
      </section>

      <div className="row">
        <section className="card pad" style={{ flex: '2 1 520px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <h2>Precisa de você</h2>
            <span className="chip c-brand">{pend.length}</span>
            {escolher > 0 && <span className="chip c-warn">{escolher} escolha(s) de versão</span>}
            {comentarios > 0 && (
              <Link href="/comentarios?aba=voce" className="chip c-warn" style={{ textDecoration: 'none' }}>
                {comentarios} comentário(s)
              </Link>
            )}
            {pode(cliente, 'piloto') && (
              <Link href="/piloto" className="chip c-vi" style={{ textDecoration: 'none' }}>
                <Icone n="bolt" s={14} />
                Nível: {autonomia.preset === 'personalizado' ? 'Personalizado' : NOMES_PRESET[autonomia.preset].nome}
              </Link>
            )}
            <Link href="/aprovacoes" className="small" style={{ marginLeft: 'auto', fontWeight: 600 }}>
              Abrir fila completa
            </Link>
          </div>
          {ger.map((it, k) => (
            <article key={it.id} className="it">
              <Miniatura url={thumb(k)?.url} video={thumb(k)?.video} w={64} h={90} gerando nome="" />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <ChipFormato f={it.formato} />
                  <ChipStatus i={it} />
                </div>
                <h3>
                  #{it.codigo} {titulo(it)}
                </h3>
              </div>
            </article>
          ))}
          {pend.length ? (
            pend.slice(0, 4).map((it, k) => (
              <article key={it.id} className="it" style={{ flexWrap: 'wrap' }}>
                <Miniatura url={thumb(ger.length + k)?.url} video={thumb(ger.length + k)?.video} w={64} h={90} nome="" />
                <div style={{ flex: '1 1 240px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <ChipFormato f={it.formato} />
                    <ChipNota nota={it.nota} />
                    <ChipCusto custo={custos[it.id]} />
                  </div>
                  <h3>{titulo(it)}</h3>
                  <p className="small mu" style={{ margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                    {it.legenda}
                  </p>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <BotaoAcao acao={aprovar} arg={{ codigo: it.codigo, modo: 'proximo', quando: null }} className="btn">
                    Aprovar
                  </BotaoAcao>
                  <Link className="btn2" href={`/aprovacoes?item=${it.codigo}`}>
                    Revisar
                  </Link>
                </div>
              </article>
            ))
          ) : (
            <div className="empty">
              <b>Nada esperando você</b>
              <span className="small mu">Quando um item ficar pronto, ele aparece aqui e no WhatsApp.</span>
              <BotaoGerar classe="btn2 sm">Gerar um item agora</BotaoGerar>
            </div>
          )}
        </section>
        <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          {saude ? (
            <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <h2>Saúde do sistema</h2>
                <span className="xs mu" style={{ marginLeft: 'auto' }}>
                  {vistoMin === null ? 'sem sinal' : vistoMin < 1 ? 'visto agora' : `visto há ${vistoMin} min`}
                </span>
              </div>
              <Estado ok={procOk} nome="Processador (VM)" valor={procOk ? 'online' : 'parado'} forte={!procOk} />
              <Estado ok={saude.firestore.ok} nome="Firestore" valor={saude.firestore.ok ? 'ok' : 'erro'} forte={!saude.firestore.ok} />
              <Estado
                ok={!!proc?.ffmpeg && !/ausente/.test(proc.ffmpeg)}
                nome="FFmpeg e whisper.cpp"
                valor={proc?.ffmpeg ? `${proc.ffmpeg.match(/version (\S+)/)?.[1] ?? '?'} · ${proc.whisper ? 'ok' : 'sem whisper'}` : '—'}
              />
              <Estado ok={waOk} nome="WhatsApp" valor={waOk ? 'conectado' : 'desconectado'} forte />
              <Estado ok={!!perfil.tokenCifrado} aviso nome="Instagram" valor={perfil.tokenCifrado ? `@${perfil.username}` : 'sem token'} forte />
            </section>
          ) : (
            <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <h2>Conexões</h2>
              <Estado ok={!!perfil.tokenCifrado} aviso nome="Instagram" valor={perfil.tokenCifrado ? `@${perfil.username}` : 'não conectado'} forte />
              <Estado ok={!!perfil.numeroWhatsapp} aviso nome="WhatsApp de aprovação" valor={perfil.numeroWhatsapp ? 'cadastrado' : 'sem número'} forte />
            </section>
          )}
          {pode(cliente, 'piloto') && acoesHoje.length > 0 && (
            <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <h2>Ações automáticas de hoje</h2>
                <Link href="/piloto" className="small" style={{ marginLeft: 'auto', fontWeight: 600 }}>
                  Histórico
                </Link>
              </div>
              {acoesHoje.slice(0, 5).map((a) => (
                <div key={a.id} style={{ display: 'flex', gap: 12, fontSize: 14, opacity: a.desfeitaEm ? 0.6 : 1 }}>
                  <span className="small mu" style={{ width: 44, flex: 'none' }}>
                    {fhora(a.em)}
                  </span>
                  <span>
                    {a.alvo.replace('itens/', '#')}: {a.detalhe}
                    {a.desfeitaEm ? ' (desfeita)' : ''}
                  </span>
                </div>
              ))}
            </section>
          )}
          <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2>Atividade de hoje</h2>
            {atividade.length ? (
              atividade.slice(0, 6).map((l, k) => (
                <div key={k} style={{ display: 'flex', gap: 12, fontSize: 14 }}>
                  <span className="small mu" style={{ width: 44, flex: 'none' }}>
                    {fhora(l.em)}
                  </span>
                  <span>{l.texto}</span>
                </div>
              ))
            ) : (
              <p className="small mu" style={{ margin: 0 }}>
                Nada aconteceu hoje ainda.
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function Estado({ ok, nome, valor, forte, aviso }: { ok: boolean; nome: string; valor: string; forte?: boolean; aviso?: boolean }) {
  const cor = ok ? 'var(--ok)' : aviso ? 'var(--wa)' : 'var(--bad)';
  return (
    <div className="st">
      <i style={{ background: cor }} />
      {nome}
      <span className={`small${forte ? '' : ' mu'}`} style={{ marginLeft: 'auto', ...(forte ? { fontWeight: 600, color: cor } : {}) }}>
        {valor}
      </span>
    </div>
  );
}
