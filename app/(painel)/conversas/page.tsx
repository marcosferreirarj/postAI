import Link from 'next/link';
import { lerConversas, lerMensagens, janela } from '@/lib/conversas';
import { lerLink } from '@/lib/contaPainel';
import { exigirContexto, type Contexto } from '@/lib/contexto';
import { listarItens } from '@/lib/dados';
import { acessoInstagram } from '@/lib/instagramPainel';
import { MAX_TEXTO_DM, type RegraDm } from '@/lib/regrasDm';
import { conversasDaConta, mensagensDaConversa } from '@/processador/instagram';
import { BotaoAcao } from '../Botoes';
import { apagarRegra, criarRegra, ligarRegra } from '../acoesConversas';
import { Cabecalho, fdata, titulo } from '../ui';
import { Responder } from './Responder';

const SemInstagram = () => (
  <section className="card empty">
    <b>Conecte o Instagram para ver o Direct aqui</b>
    <Link className="btn" href="/configuracoes?aba=instagram">
      Conectar
    </Link>
  </section>
);

async function Direct({ c, aberta }: { c: Contexto; aberta?: string }) {
  const a = await acessoInstagram(c);
  if (!a) return <SemInstagram />;
  const r = await conversasDaConta(a.token);
  if (!r.ok)
    return (
      <section className="card empty">
        <b>{/\((10|200)\)|permission/i.test(r.erro) ? 'O token do Instagram não tem a permissão de mensagens' : 'Não deu para ler o Direct agora'}</b>
        <span className="small mu">{r.erro}</span>
        <Link className="btn2" href="/ajuda/instagram">
          Ver como gerar o token com a permissão
        </Link>
      </section>
    );
  const conversas = lerConversas(r.json, a);
  if (!conversas.length) return <p className="mu">Nenhuma conversa ainda. As que estão em “Solicitações” no Instagram só aparecem depois de aceitas.</p>;
  const atual = conversas.find((x) => x.id === aberta);
  const m = atual ? await mensagensDaConversa(atual.id, a.token) : null;
  const mensagens = m?.ok ? lerMensagens(m.json, a) : [];
  const livre = janela(mensagens);
  return (
    <div className="row">
      <nav className="q" aria-label="Conversas">
        {conversas.map((x) => (
          <Link key={x.id} href={`/conversas?c=${encodeURIComponent(x.id)}`} className={`qi${x.id === atual?.id ? ' on' : ''}`} aria-current={x.id === atual?.id ? 'page' : undefined} style={{ textDecoration: 'none', color: 'inherit', justifyContent: 'space-between' }}>
            <b style={{ overflowWrap: 'anywhere' }}>@{x.com}</b>
            <span className="xs mu">{fdata(x.atualizada)}</span>
          </Link>
        ))}
      </nav>
      <section className="card pad" style={{ flex: '999 1 460px', display: 'flex', flexDirection: 'column', gap: 14 }} aria-label="Mensagens">
        {!atual ? (
          <p className="mu" style={{ margin: 0 }}>
            Escolha uma conversa.
          </p>
        ) : m && !m.ok ? (
          <p role="alert" className="small" style={{ margin: 0, color: 'var(--bad)' }}>
            {m.erro}
          </p>
        ) : (
          <>
            <h2>@{atual.com}</h2>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {mensagens.map((x) => (
                <li key={x.id} style={{ alignSelf: x.minha ? 'flex-end' : 'flex-start', maxWidth: '80%', padding: '8px 12px', borderRadius: 12, background: x.minha ? 'var(--bs)' : 'var(--sf2)' }}>
                  <span className="sr-only">{x.minha ? 'Você' : `@${x.de}`}: </span>
                  <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{x.texto || <i className="mu">Foto, áudio ou figurinha: veja no Instagram</i>}</span>
                  <span className="xs mu" style={{ display: 'block' }}>
                    {fdata(x.em)}
                  </span>
                </li>
              ))}
            </ol>
            {livre ? (
              <Responder key={atual.id} para={livre.para} ate={fdata(livre.ate)} />
            ) : (
              <p className="small mu" style={{ margin: 0 }}>
                Passaram 24 horas da última mensagem da pessoa, e a Meta não deixa responder por aqui. Responda no aplicativo do Instagram.
              </p>
            )}
          </>
        )}
      </section>
    </div>
  );
}

async function Regras({ c }: { c: Contexto }) {
  const [doc, itens, { link, cliques }] = await Promise.all([c.db.doc('config/regrasDm').get(), listarItens(100), lerLink(c)]);
  const regras = (doc.get('lista') as RegraDm[] | undefined) ?? [];
  const enviadas = await Promise.all(regras.map(async (r) => (await c.db.collection('comentarios').where('dm.regra', '==', r.id).where('dm.estado', '==', 'enviada').count().get()).data().count));
  const publicados = itens.filter((i) => i.status === 'PUBLICADO' && i.igMediaId);
  const nome = (codigo: string) => {
    const i = itens.find((x) => String(x.codigo) === codigo);
    return i ? `#${codigo} ${titulo(i)}` : `Post #${codigo}`;
  };
  const porPost = new Map<string, number>();
  for (const d of cliques) for (const [p, n] of Object.entries(d.porPost)) porPost.set(p, (porPost.get(p) ?? 0) + n);
  const ranking = [...porPost].sort((a, b) => b[1] - a[1]).slice(0, 10);
  return (
    <div className="row">
      <div style={{ flex: '999 1 460px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-label="Regras">
          <h2>Regras</h2>
          {!regras.length && (
            <p className="mu" style={{ margin: 0 }}>
              Nenhuma regra. Crie uma e peça no post: “Comente QUERO que eu te chamo”.
            </p>
          )}
          {regras.map((r, i) => (
            <article key={r.id} className="it" style={{ flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                <b>{r.palavras.join(', ')}</b>
                <span className="small" style={{ overflowWrap: 'anywhere' }}>{r.texto}</span>
                <span className="xs mu">
                  {r.item ? nome(r.item) : 'Todos os posts'}
                  {r.link && ' · com o link do WhatsApp'} · {enviadas[i]} {enviadas[i] === 1 ? 'mensagem enviada' : 'mensagens enviadas'}
                </span>
              </div>
              <span className={`chip ${r.ativa ? 'c-ok' : 'c-mu'}`}>{r.ativa ? 'Ligada' : 'Desligada'}</span>
              <BotaoAcao acao={ligarRegra} arg={{ id: r.id, ativa: !r.ativa }} className="btn2 sm">
                {r.ativa ? 'Desligar' : 'Ligar'}
              </BotaoAcao>
              <BotaoAcao acao={apagarRegra} arg={r.id} className="btn2 sm">
                Apagar
              </BotaoAcao>
            </article>
          ))}
        </section>
        <form action={criarRegra} className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>Nova regra</h2>
          <label className="f">
            Quando comentarem
            <input type="text" name="palavras" required maxLength={400} placeholder="quero, eu quero, preço" />
            <span className="xs mu">Separe por vírgula. Maiúsculas e acentos não fazem diferença.</span>
          </label>
          <label className="f">
            Em
            <select name="item" defaultValue="">
              <option value="">Todos os posts</option>
              {publicados.map((i) => (
                <option key={i.id} value={i.codigo}>
                  #{i.codigo} {titulo(i).slice(0, 70)}
                </option>
              ))}
            </select>
          </label>
          <label className="f">
            Mandar no Direct
            <textarea name="texto" rows={3} required maxLength={MAX_TEXTO_DM} placeholder="Oi! Vi seu comentário. Me chama no WhatsApp que eu te passo tudo:" />
          </label>
          <label className="small" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input type="checkbox" name="link" defaultChecked={!!link} />
            Pôr o link do WhatsApp no fim: mostra qual post trouxe a conversa
          </label>
          <p className="xs mu" style={{ margin: 0 }}>
            A mensagem sai em até 5 minutos, uma por comentário. A pessoa só recebe outra se responder: é regra da Meta.
          </p>
          <div>
            <button className="btn">Criar e ligar</button>
          </div>
        </form>
      </div>
      <section className="card pad" style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <h2>Posts que trouxeram conversa</h2>
        <span className="small mu">Cliques no link do WhatsApp nos últimos 30 dias</span>
        {ranking.length ? (
          ranking.map(([p, n]) => (
            <div key={p} className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <span>{nome(p)}</span>
              <b>{n}</b>
            </div>
          ))
        ) : (
          <span className="small">Nenhum clique vindo de post ainda.</span>
        )}
      </section>
    </div>
  );
}

export default async function Conversas({ searchParams }: { searchParams: Promise<{ aba?: string; c?: string }> }) {
  const ctx = await exigirContexto('conversas');
  const { aba, c } = await searchParams;
  const regras = aba === 'regras';
  return (
    <main>
      <Cabecalho titulo="Conversas" sub="Direct do Instagram, lido na hora. O postAI não guarda as mensagens." />
      <nav className="tabs" aria-label="Conversas">
        <Link href="/conversas" className={regras ? '' : 'on'} aria-current={regras ? undefined : 'page'}>
          Direct
        </Link>
        <Link href="/conversas?aba=regras" className={regras ? 'on' : ''} aria-current={regras ? 'page' : undefined}>
          Comentário vira mensagem
        </Link>
      </nav>
      {regras ? <Regras c={ctx} /> : <Direct c={ctx} aberta={c} />}
    </main>
  );
}
