import type { ReactNode } from 'react';
import Link from 'next/link';
import { lerConfigNotificacoes, lerPerfilCache, listarItens, listarPrintsCache } from '@/lib/dados';
import { lerChaves } from '@/lib/chavesPainel';
import { pode, type Recurso } from '@/lib/clientes';
import { chaveFixa } from '@/lib/bancoMarca';
import { exigirContexto } from '@/lib/contexto';
import { finalDe } from '@/lib/chaves';
import { estadoInstancia } from '@/lib/evolutionPainel';
import { linkPrevia } from '@/lib/midiaPainel';
import { LOGO_CHAVE, MAX_ASSINATURA, MAX_ESTILO_VIDEO } from '@/lib/perfil';
import { ESTIMATIVA_REFERENCIAS, reais } from '@/lib/orcamento';
import { BotaoAcao } from '../Botoes';
import { conectarInstagram, conectarTiktok, conectarYoutube, desconectarInstagram, desconectarWhatsapp, salvarChaves, salvarMolde, salvarNumeroWhatsapp, salvarTokenMeta, salvarTom, gerarReferencias, decidirReferencias } from '../acoes';
import { Cabecalho, Icone } from '../ui';
import { FormMarca, SeletorVoz } from './Clientes';
import { ConectarWhatsapp } from './ConectarWhatsapp';
import { LinkWhatsapp } from './LinkWhatsapp';
import { ConfigEmail } from './Notificacoes';
import { EnviarAnimacao, GaleriaPrints } from './Prints';

const ABAS = [
  ['instagram', 'Instagram'],
  ['whatsapp', 'WhatsApp'],
  ['email', 'E-mail'],
  ['notificacoes', 'Notificações'],
  ['marca', 'Marca'],
  ['molde', 'Molde do vídeo'],
  ['prints', 'Prints do sistema'],
  ['tom', 'Tom'],
  ['youtube', 'YouTube'],
  ['tiktok', 'TikTok'],
  ['chaves', 'Chaves'],
] as const;

/** Abas que nem todo tipo de cliente tem. */
const RECURSO: Partial<Record<(typeof ABAS)[number][0], Recurso>> = { molde: 'molde', prints: 'prints', youtube: 'youtube', tiktok: 'tiktok', chaves: 'chaves' };

/** Uma integração da aba Chaves: situação (nunca o segredo) e o formulário que testa antes de gravar. */
function CartaoChave(p: { grupo: string; titulo: string; ajuda?: string; rotuloId?: string; id?: string; final: string | null; origem: string | null; rotuloSegredo: string }) {
  const instalada = p.final !== null;
  return (
    <form action={salvarChaves} className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input type="hidden" name="grupo" value={p.grupo} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <h2>{p.titulo}</h2>
        <span className={`chip ${instalada ? 'c-ok' : 'c-mu'}`} style={{ marginLeft: 'auto' }}>
          {instalada ? `Instalada (${p.origem === 'painel' ? 'painel' : 'ambiente'}) ${p.final}` : 'Não instalada'}
        </span>
      </div>
      {p.ajuda && (
        <Link href={p.ajuda} className="small underline">
          Onde pegar
        </Link>
      )}
      {p.rotuloId && (
        <>
          <label className="f" htmlFor={`${p.grupo}-id`}>
            {p.rotuloId}
          </label>
          <input id={`${p.grupo}-id`} name="id" defaultValue={p.id ?? ''} autoComplete="off" required />
        </>
      )}
      <label className="f" htmlFor={`${p.grupo}-seg`}>
        {p.rotuloSegredo}
      </label>
      <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input
          type="password"
          id={`${p.grupo}-seg`}
          name="segredo"
          autoComplete="off"
          placeholder={instalada && p.rotuloId ? 'Deixe vazio para manter a atual' : ''}
          required={!instalada || !p.rotuloId}
          style={{ flex: '1 1 220px' }}
        />
        <button className="btn">Testar e guardar</button>
      </span>
    </form>
  );
}
/** Direta (app único da Meta) quando o admin ligou; senão, o token colado pelo passo a passo. */
function ConexaoInstagram({ direta }: { direta: boolean }) {
  const manual = (
    <>
      <ol className="mu" style={{ margin: 0, paddingLeft: 20, lineHeight: 1.8, listStyle: 'decimal' }}>
        <li>
          Gere o token no painel da Meta seguindo o{' '}
          <Link href="/ajuda/instagram" className="underline">
            passo a passo
          </Link>
          .
        </li>
        <li>Cole o token abaixo e valide.</li>
        <li>Pronto: o postAI renova o token sozinho antes de vencer.</li>
      </ol>
      <form action={salvarTokenMeta} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="f" htmlFor="tok">
          Token de acesso (Instagram Login)
        </label>
        <span style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input type="password" id="tok" name="token" placeholder="IGAA…" autoComplete="off" required style={{ flex: '1 1 220px' }} />
          <button className="btn">Validar e guardar</button>
        </span>
      </form>
    </>
  );
  if (!direta) return manual;
  return (
    <>
      <form action={conectarInstagram} style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
        <button className="btn">Conectar com o Instagram</button>
        <span className="small mu">Abre a tela do Instagram. A conta precisa ser profissional (empresa ou criador). Deixe todas as permissões marcadas.</span>
      </form>
      <details>
        <summary className="small" style={{ cursor: 'pointer' }}>
          Prefiro colar um token
        </summary>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12 }}>{manual}</div>
      </details>
    </>
  );
}

type Aba = (typeof ABAS)[number][0];

const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const estadoWhats = () => Promise.race([estadoInstancia(), new Promise<{ estado: string }>((r) => setTimeout(() => r({ estado: 'sem resposta' }), 4000))]);

export default async function Configuracoes({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba: pedida } = await searchParams;
  const ctx = await exigirContexto();
  const { cliente, marca } = ctx;
  const robo = pode(cliente, 'robo');
  const abas = ABAS.filter(([k]) => !RECURSO[k] || pode(cliente, RECURSO[k]));
  const aba: Aba = abas.some(([k]) => k === pedida) ? (pedida as Aba) : 'instagram';
  // As chaves valem para o sistema todo: quem não as gerencia nem as carrega.
  const [perfil, whats, chaves] = await Promise.all([lerPerfilCache(), robo ? estadoWhats() : { estado: '' }, pode(cliente, 'chaves') ? lerChaves() : null]);
  const credYt = chaves?.youtube ?? null;
  const credTk = chaves?.tiktok ?? null;
  const waOk = whats.estado === 'open';
  const marcas: Partial<Record<Aba, string>> = { instagram: perfil.tokenCifrado ? '' : 'var(--wa)', whatsapp: robo ? (waOk ? '' : 'var(--bad)') : perfil.numeroWhatsapp ? '' : 'var(--wa)' };

  let corpo: ReactNode = null;
  if (aba === 'instagram') {
    const direta = pode(cliente, 'uso') && !perfil.tokenCifrado && !!(await lerChaves()).instagram;
    const diasToken = perfil.tokenExpiraEm ? Math.round((Date.parse(perfil.tokenExpiraEm) - Date.now()) / 86_400_000) : null;
    corpo = (
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2>Conta do Instagram</h2>
          <span className={`chip ${perfil.tokenCifrado ? 'c-ok' : 'c-warn'}`} style={{ marginLeft: 'auto' }}>
            {perfil.tokenCifrado ? 'Conectada' : 'Não conectada'}
          </span>
        </div>
        {perfil.tokenCifrado ? (
          <form action={desconectarInstagram} className="it" style={{ flexWrap: 'wrap' }}>
            <b>@{perfil.username}</b>
            <span className="small mu" style={{ flex: '1 1 220px' }}>
              Token válido até {data(perfil.tokenExpiraEm)}
              {diasToken !== null && ` (mais ${diasToken} dias)`} · renova sozinho antes de vencer
            </span>
            <button className="btn2 sm">Desconectar</button>
          </form>
        ) : (
          <ConexaoInstagram direta={direta} />
        )}
        <span className="xs mu" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icone n="lock" s={14} />
          Guardado criptografado. Só o processador lê.
        </span>
      </section>
    );
  }
  if (aba === 'whatsapp') {
    corpo = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexWrap: 'wrap', gap: 22 }}>
          <div style={{ flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h2>WhatsApp de aprovação</h2>
              {robo ? (
                <span className={`chip ${waOk ? 'c-ok' : 'c-bad'}`} style={{ marginLeft: 'auto' }}>
                  {waOk ? 'Conectado' : whats.estado === 'connecting' ? 'Aguardando o QR' : 'Desconectado'}
                </span>
              ) : (
                <span className={`chip ${perfil.numeroWhatsapp ? 'c-ok' : 'c-warn'}`} style={{ marginLeft: 'auto' }}>
                  {perfil.numeroWhatsapp ? 'Cadastrado' : 'Sem número'}
                </span>
              )}
            </div>
            <form action={salvarNumeroWhatsapp} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label className="f" htmlFor="wan">
                Seu número com DDI e DDD (só ele pode aprovar)
              </label>
              <span style={{ display: 'flex', gap: 8 }}>
                <input type="tel" id="wan" name="numeroWhatsapp" defaultValue={perfil.numeroWhatsapp} placeholder="55 21 99999-8888" inputMode="numeric" />
                <button className="btn2">Salvar</button>
              </span>
            </form>
            <div className="small" style={{ padding: 12, borderRadius: 10, background: 'var(--sf2)', lineHeight: 1.8 }}>
              <b>Comandos</b>
              <br />
              <code>A 12</code> aprova o item 12 (vai para o próximo horário livre)
              <br />
              <code>R 12 motivo</code> pede refação do item 12
            </div>
          </div>
          {robo && (
            <div style={{ flex: '0 0 180px', display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
              {waOk ? (
                <>
                  <div className="qr">
                    <div style={{ color: 'var(--ok)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <Icone n="check" s={40} />
                      <b>Conectado</b>
                    </div>
                  </div>
                  <form action={desconectarWhatsapp} style={{ width: '100%' }}>
                    <button className="btn2" style={{ width: '100%' }}>
                      Desconectar
                    </button>
                  </form>
                </>
              ) : (
                <ConectarWhatsapp temNumero={!!perfil.numeroWhatsapp} />
              )}
            </div>
          )}
        </section>
        {pode(cliente, 'link_whatsapp') && <LinkWhatsapp c={ctx} numero={perfil.numeroWhatsapp} />}
      </div>
    );
  }
  if (aba === 'marca') {
    const [logoUrl, itens] = await Promise.all([perfil.logoMime ? linkPrevia(chaveFixa(marca.id, LOGO_CHAVE)) : null, listarItens(100)]);
    const comFoto = itens.find((i) => i.arquivos.some((a) => a.tipo === 'imagem'));
    const foto = comFoto ? await linkPrevia(comFoto.arquivos.find((a) => a.tipo === 'imagem')!.chave) : null;
    const molde = pode(cliente, 'molde');
    const animUrl = molde && perfil.animacaoChave ? await linkPrevia(perfil.animacaoChave) : null;
    corpo = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <FormMarca perfil={perfil} logoUrl={logoUrl} foto={foto} />
        {molde && <EnviarAnimacao url={animUrl} />}
      </div>
    );
  }
  if (aba === 'molde') {
    const refs = await Promise.all((perfil.referencias ?? []).map((r) => linkPrevia(r.chave)));
    corpo = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 860 }}>
        <form action={salvarMolde} className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>Molde do vídeo</h2>
          <p className="small mu" style={{ margin: 0 }}>
            Todo Reel segue o mesmo molde: gancho, 3 pontos e fechamento; o mesmo personagem e cenário; selo da série (no tema) e capa no mesmo modelo.
          </p>
          <label className="f">
            Personagem e cenário da casa
            <textarea name="estiloVideo" rows={4} maxLength={MAX_ESTILO_VIDEO} defaultValue={perfil.estiloVideo ?? ''} placeholder="Ex.: mulher de 30 anos, cabelo cacheado curto, avental verde; cozinha clara com bancada de madeira; luz natural de janela; câmera na altura do peito, cortes rápidos" />
          </label>
          <label className="f">
            Frase de fechamento
            <input type="text" name="assinatura" maxLength={MAX_ASSINATURA} defaultValue={perfil.assinatura ?? ''} placeholder="Ex.: Salva esse vídeo e testa amanhã." />
          </label>
          <div>
            <button className="btn">Salvar</button>
          </div>
        </form>
        <section className="card pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2>Imagens de referência</h2>
          <p className="small mu" style={{ margin: 0 }}>
            Duas imagens do personagem da casa (sem pessoa real) que vão em todo pedido de vídeo, para o Omni manter o mesmo rosto, roupa e lugar. Só valem depois de aprovadas.
          </p>
          {refs.some(Boolean) && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {refs.map((u, i) => (u ? <img key={i} src={u} alt={i ? 'Personagem no cenário' : 'Personagem'} style={{ width: 180, aspectRatio: '9/16', objectFit: 'cover', borderRadius: 10 }} /> : null))}
            </div>
          )}
          <p className="small" style={{ margin: 0 }}>
            {!perfil.referencias?.length ? 'Nenhuma referência: os vídeos seguem só o texto do molde.' : perfil.refsAprovadas ? 'Aprovadas: em uso nos próximos Reels.' : 'Esperando sua aprovação.'}
          </p>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <BotaoAcao acao={gerarReferencias} arg={undefined} className={perfil.referencias?.length ? 'btn2' : 'btn'}>
              {perfil.referencias?.length ? 'Gerar de novo' : 'Gerar referências'} · ≈ R$ {reais(ESTIMATIVA_REFERENCIAS)}
            </BotaoAcao>
            {!!perfil.referencias?.length && !perfil.refsAprovadas && (
              <BotaoAcao acao={decidirReferencias} arg="aprovar" className="btn">
                Aprovar
              </BotaoAcao>
            )}
            {!!perfil.referencias?.length && (
              <BotaoAcao acao={decidirReferencias} arg="remover">
                Remover
              </BotaoAcao>
            )}
          </div>
        </section>
      </div>
    );
  }
  if (aba === 'email' || aba === 'notificacoes') corpo = <ConfigEmail key={aba} aba={aba} inicial={await lerConfigNotificacoes()} />;
  if (aba === 'prints') {
    const prints = await listarPrintsCache();
    corpo = <GaleriaPrints prints={await Promise.all(prints.map(async (p) => ({ id: p.id, rotulo: p.rotulo, descricao: p.descricao, largura: p.largura, altura: p.altura, url: await linkPrevia(p.chave) })))} />;
  }
  if (aba === 'tom') {
    const campos = [
      ['tom', 'Tom de voz', 'Ex.: próximo, leve, sem jargão', perfil.tom],
      ['cta', 'Chamada para ação', 'Ex.: Salve para testar amanhã', perfil.cta],
      ['paleta', 'Estilo visual', 'Ex.: luz natural, minimalista', perfil.paleta],
      ['clichesProibidos', 'Clichês proibidos', 'Ex.: Você sabia que…', perfil.clichesProibidos],
    ] as const;
    corpo = (
      <form action={salvarTom} className="card pad" style={{ maxWidth: 860, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2>Tom</h2>
        <p className="small mu" style={{ margin: 0 }}>
          {pode(cliente, 'piloto') ? (
            <>
              As regras de aprovação ficam no <Link href="/piloto">Piloto automático</Link>.
            </>
          ) : (
            'Quanto mais a IA souber do negócio, melhores saem os posts. Nada é publicado sem a sua aprovação.'
          )}
        </p>
        <label className="f">
          Voz da narração
          <SeletorVoz inicial={perfil.voz} />
        </label>
        <label className="f">
          Sobre o negócio
          <textarea name="sobreNegocio" rows={3} maxLength={2000} defaultValue={perfil.sobreNegocio} placeholder="O que vende, para quem, diferenciais e o que nunca dizer" />
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 12 }}>
          {campos.map(([k, l, p, v]) => (
            <label key={k} className="f">
              {l}
              <textarea name={k} rows={2} maxLength={500} defaultValue={v} placeholder={p} />
            </label>
          ))}
        </div>
        <div>
          <button className="btn">Salvar</button>
        </div>
      </form>
    );
  }
  if (aba === 'youtube') {
    corpo = (
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2>Canal do YouTube (Shorts)</h2>
          <span className={`chip ${perfil.ytRefreshCifrado ? 'c-ok' : 'c-mu'}`} style={{ marginLeft: 'auto' }}>
            {perfil.ytRefreshCifrado ? 'Conectado' : 'Não conectado'}
          </span>
        </div>
        <p className="small mu" style={{ margin: 0 }}>
          {perfil.ytRefreshCifrado ? (
            <>
              Conectado ao canal <b style={{ color: 'var(--tx)' }}>{perfil.ytCanal || perfil.ytCanalId}</b>. Os vídeos com YouTube em &quot;Publicar em&quot; sobem quando a hora de publicar é
              definida, e o YouTube publica na hora agendada.
            </>
          ) : (
            'Nenhum canal ainda. Siga o passo a passo para configurar o Google e conectar. No login, escolha o canal, não a conta pessoal.'
          )}
        </p>
        <form action={conectarYoutube} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className="btn" disabled={!credYt}>
            {perfil.ytRefreshCifrado ? 'Reconectar YouTube' : 'Conectar YouTube'}
          </button>
          <Link href="/ajuda/youtube" className="btn2">
            Passo a passo
          </Link>
          {!credYt && <span className="xs mu" style={{ flexBasis: '100%' }}>Faltam as chaves do Google (aba Chaves).</span>}
        </form>
      </section>
    );
  }

  if (aba === 'chaves' && chaves) {
    corpo = (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <CartaoChave grupo="youtube" titulo="YouTube (cliente OAuth do Google)" ajuda="/ajuda/youtube" rotuloId="ID do cliente" id={credYt?.id}
          final={credYt ? finalDe(credYt.segredo) : null} origem={credYt?.origem ?? null} rotuloSegredo="Chave secreta do cliente" />
        <CartaoChave grupo="tiktok" titulo="TikTok (app do Login Kit)" ajuda="/ajuda/tiktok" rotuloId="Client key" id={credTk?.chave}
          final={credTk ? finalDe(credTk.segredo) : null} origem={credTk?.origem ?? null} rotuloSegredo="Client secret" />
        <CartaoChave grupo="gemini" titulo="Gemini (Google AI Studio)" final={chaves.gemini ? finalDe(chaves.gemini.chave) : null}
          origem={chaves.gemini?.origem ?? null} rotuloSegredo="Chave da API do Gemini" />
        <span className="xs mu" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icone n="lock" s={14} />
          Cada chave é testada antes de guardar e fica criptografada. &quot;Ambiente&quot; = veio das variáveis do servidor; ao guardar aqui, esta passa a valer.
        </span>
      </div>
    );
  }

  if (aba === 'tiktok') {
    const conectado = !!perfil.tkRefreshCifrado;
    corpo = (
      <section className="card pad" style={{ maxWidth: 720, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <h2>Conta do TikTok (rascunho)</h2>
          <span className={`chip ${conectado ? 'c-ok' : 'c-mu'}`} style={{ marginLeft: 'auto' }}>
            {conectado ? 'Conectado' : 'Não conectado'}
          </span>
        </div>
        <p className="small mu" style={{ margin: 0 }}>
          {conectado ? (
            <>
              Conectado como <b style={{ color: 'var(--tx)' }}>{perfil.tkUsuario || 'conta do TikTok'}</b> até {data(perfil.tkRefreshVenceEm)} (renova sozinho). Na hora de publicar, o vídeo
              chega como rascunho no app do TikTok e a legenda vem no WhatsApp: você cola e publica.
            </>
          ) : (
            'Nenhuma conta ainda. Siga o passo a passo para criar o app no TikTok for Developers e conectar.'
          )}
        </p>
        <form action={conectarTiktok} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className="btn" disabled={!credTk}>
            {conectado ? 'Reconectar TikTok' : 'Conectar TikTok'}
          </button>
          <Link href="/ajuda/tiktok" className="btn2">
            Passo a passo
          </Link>
          {!credTk && <span className="xs mu" style={{ flexBasis: '100%' }}>Faltam as chaves do app do TikTok (aba Chaves).</span>}
        </form>
      </section>
    );
  }

  return (
    <main>
      <Cabecalho titulo="Configurações" sub="Conexões, marca e tom das publicações" />
      <nav className="tabs" aria-label="Seções das configurações">
        {abas.map(([k, l]) => (
          <Link key={k} href={`/configuracoes?aba=${k}`} className={aba === k ? 'on' : ''} aria-current={aba === k ? 'page' : undefined}>
            {l}
            {marcas[k] && (
              <span style={{ color: marcas[k] }} aria-label="pendente">
                {' '}
                ●
              </span>
            )}
          </Link>
        ))}
      </nav>
      {corpo}
    </main>
  );
}
