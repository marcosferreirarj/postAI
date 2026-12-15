import Link from 'next/link';
import { IMPOSTO_META, NOME_OBJETIVO, contasDoToken, numerosDaMeta, totalComImposto, type Anuncio, type ConfigAnuncios } from '@/lib/anuncios';
import { exigirContexto } from '@/lib/contexto';
import { decifrar } from '@/lib/cripto';
import { listarItens } from '@/lib/dados';
import { BotaoAcao } from '../Botoes';
import { conectarAnuncios, desconectarAnuncios, escolherConta, pausarAnuncio } from '../acoesAnuncios';
import { Cabecalho, dinheiro, fdata, titulo } from '../ui';
import { FormAnuncio } from './FormAnuncio';
import { Ligar } from './Ligar';

const PERMISSOES = ['ads_management', 'pages_show_list', 'pages_read_engagement', 'pages_manage_ads', 'instagram_basic', 'business_management'];

function Conectar() {
  return (
    <section className="card pad" style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2>Conectar a conta de anúncios</h2>
      <p className="small mu" style={{ margin: 0 }}>
        A verba sai da sua conta de anúncios, direto para a Meta: o postAI não recebe nem cobra nada por ela.
      </p>
      <ol style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, listStyle: 'decimal' }}>
        <li>Tenha uma Página do Facebook ligada a este Instagram e uma conta de anúncios em reais, com forma de pagamento.</li>
        <li>
          Em <a href="https://business.facebook.com/settings/system-users" target="_blank" rel="noopener noreferrer">Configurações do negócio › Usuários do sistema</a>, crie um usuário e dê a ele acesso à Página, ao Instagram e à conta de anúncios.
        </li>
        <li>
          Clique em <b>Gerar token</b>, escolha o seu app e marque: <code>{PERMISSOES.join(', ')}</code>
        </li>
        <li>Cole o token abaixo.</li>
      </ol>
      <form action={conectarAnuncios} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input type="password" name="token" required autoComplete="off" aria-label="Token de anúncios" placeholder="EAA…" style={{ flex: '1 1 260px' }} />
        <button className="btn">Validar e guardar</button>
      </form>
    </section>
  );
}

async function Escolher({ token }: { token: string }) {
  const r = await contasDoToken(token);
  return (
    <section className="card pad" style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2>Qual conta usar</h2>
      {!r.ok ? (
        <p role="alert" style={{ margin: 0, color: 'var(--bad)' }}>{r.erro}</p>
      ) : !r.contas.length || !r.paginas.length ? (
        <p style={{ margin: 0 }}>
          {!r.contas.length ? 'O token não dá acesso a nenhuma conta de anúncios ativa.' : 'O token não dá acesso a nenhuma Página com Instagram ligado.'} Ajuste os acessos do usuário do sistema, gere outro token e conecte de novo.
        </p>
      ) : (
        <form action={escolherConta} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 14 }}>
          <label className="f">
            Conta de anúncios
            <select name="conta">
              {r.contas.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome} ({c.moeda})
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            Página do Facebook
            <select name="pagina">
              {r.paginas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </select>
          </label>
          <div>
            <button className="btn">Usar estas</button>
          </div>
        </form>
      )}
      <form action={desconectarAnuncios}>
        <button className="btn2 sm">Trocar o token</button>
      </form>
    </section>
  );
}

const CHIP: Record<string, [string, string]> = { ativo: ['Ligado', 'c-ok'], pausado: ['Pausado', 'c-mu'], encerrado: ['Encerrado', 'c-mu'] };

export default async function Anuncios() {
  const c = await exigirContexto('anuncios');
  const cfg = (await c.db.doc('config/anuncios').get()).data() as ConfigAnuncios | undefined;
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  const token = cfg?.tokenCifrado && chave ? decifrar(cfg.tokenCifrado, chave) : null;
  const cabecalho = <Cabecalho titulo="Anúncios" sub={`Pagos por você, direto à Meta. Os totais já incluem cerca de ${(IMPOSTO_META * 100).toLocaleString('pt-BR')}% de impostos que ela soma à verba.`} />;
  if (!token || !cfg?.conta || !cfg.pagina)
    return (
      <main>
        {cabecalho}
        {token ? <Escolher token={token} /> : <Conectar />}
      </main>
    );
  const [docs, itens] = await Promise.all([c.db.collection('anuncios').orderBy('criadoEm', 'desc').limit(25).get(), listarItens(100)]);
  const agora = new Date().toISOString();
  const anuncios = docs.docs.map((d) => ({ ...(d.data() as Anuncio), id: d.id })).map((a) => ({ ...a, estado: a.fim && a.fim <= agora ? ('encerrado' as const) : a.estado }));
  const n = await numerosDaMeta(token, anuncios.map((a) => a.campanhaId));
  const posts = itens.filter((i) => i.status === 'PUBLICADO' && i.igMediaId).map((i) => ({ codigo: i.codigo, titulo: titulo(i).slice(0, 70) }));
  return (
    <main>
      {cabecalho}
      <div className="row">
        <section className="card pad" style={{ flex: '999 1 520px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>Seus anúncios</h2>
          {!n.ok && <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)' }}>Não deu para ler os números agora. {n.erro}</p>}
          {!anuncios.length && <p className="mu" style={{ margin: 0 }}>Nenhum anúncio ainda. Escolha um post que já foi bem e impulsione.</p>}
          {anuncios.map((a) => {
            const m = n.ok ? n.porCampanha[a.campanhaId] : undefined;
            const [rotulo, cor] = CHIP[a.estado]!;
            return (
              <article key={a.id} className="it" style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <b>
                    #{a.item} {a.titulo}
                  </b>
                  <span className="small mu">
                    {NOME_OBJETIVO[a.objetivo]} · {a.cidade} e {a.raioKm} km em volta · {dinheiro(a.verba)} em {a.dias} {a.dias === 1 ? 'dia' : 'dias'}
                    {a.fim && ` · até ${fdata(a.fim)}`}
                  </span>
                  {m && (
                    <span className="small">
                      Gasto {dinheiro(m.gasto)} · {m.alcance.toLocaleString('pt-BR')} pessoas · {a.objetivo === 'whatsapp' ? `${m.conversas} conversas` : `${m.engajamentos} interações`}
                      {m.situacao === 'PENDING_REVIEW' && ' · em revisão na Meta'}
                      {m.situacao === 'DISAPPROVED' && ' · recusado pela Meta: veja o motivo no Gerenciador'}
                    </span>
                  )}
                </div>
                <span className={`chip ${cor}`}>{rotulo}</span>
                {a.estado === 'ativo' && (
                  <BotaoAcao acao={pausarAnuncio} arg={a.id} className="btn2 sm">
                    Pausar
                  </BotaoAcao>
                )}
                {a.estado === 'pausado' && <Ligar id={a.id} verba={a.verba} total={totalComImposto(a.verba)} dias={a.dias} fim={a.fim ? fdata(a.fim) : null} />}
              </article>
            );
          })}
          <p className="xs mu" style={{ margin: 0 }}>
            Tudo aparece também no{' '}
            <a href={`https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${cfg.conta.id}`} target="_blank" rel="noopener noreferrer">
              Gerenciador de Anúncios
            </a>
            , onde você pode pausar a qualquer momento.
          </p>
        </section>
        <div style={{ flex: '1 1 340px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {posts.length ? (
            <FormAnuncio posts={posts} />
          ) : (
            <section className="card empty">
              <b>Publique um post primeiro</b>
              <span className="small mu">O anúncio usa um post que já está no seu Instagram.</span>
              <Link className="btn2" href="/aprovacoes">
                Ver aprovações
              </Link>
            </section>
          )}
          <section className="card pad small" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span>
              Conta <b>{cfg.conta.nome}</b>, Página <b>{cfg.pagina.nome}</b>
            </span>
            <form action={desconectarAnuncios}>
              <button className="btn2 sm">Desconectar</button>
            </form>
          </section>
        </div>
      </div>
    </main>
  );
}
