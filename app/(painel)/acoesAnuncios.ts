'use server';

/**
 * Anúncios da marca, na conta de anúncios do próprio cliente. Criar deixa pausado; só `ligarAnuncio` faz gastar, e
 * exige o total que a pessoa viu na tela.
 */

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { buscarCidades, contasDoToken, criarNaMeta, ligarNaMeta, pausarNaMeta, totalComImposto, validarPedido, type Anuncio, type ConfigAnuncios, type ObjetivoAnuncio } from '@/lib/anuncios';
import { exigirAcao, type Contexto } from '@/lib/contexto';
import { cifrar, decifrar } from '@/lib/cripto';

type R<T = object> = ({ ok: true; msg?: string } & T) | { ok: false; erro: string };

const ir = (k: 'msg' | 'erro', t: string): never => redirect(`/anuncios?${k}=${encodeURIComponent(t)}`);
const refConfig = (c: Contexto) => c.db.doc('config/anuncios');

async function conexao(c: Contexto): Promise<{ token: string; cfg: ConfigAnuncios } | null> {
  const cfg = (await refConfig(c).get()).data() as ConfigAnuncios | undefined;
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  return cfg?.tokenCifrado && chave ? { token: decifrar(cfg.tokenCifrado, chave), cfg } : null;
}

export async function conectarAnuncios(f: FormData): Promise<void> {
  const c = await exigirAcao('anuncios');
  const chave = process.env.POSTAI_CHAVE_CRIPTO;
  if (!chave) return ir('erro', 'POSTAI_CHAVE_CRIPTO não configurada no servidor.');
  const token = String(f.get('token') ?? '').trim();
  if (!/^[A-Za-z0-9_\-|.]{20,}$/.test(token)) return ir('erro', 'Token inválido: ele começa com EAA e tem bem mais de 20 caracteres.');
  const r = await contasDoToken(token);
  if (!r.ok) return ir('erro', r.erro);
  await refConfig(c).set({ tokenCifrado: cifrar(token, chave), conta: null, pagina: null } satisfies ConfigAnuncios);
  ir('msg', 'Token aceito. Agora escolha a conta de anúncios e a Página.');
}

export async function escolherConta(f: FormData): Promise<void> {
  const c = await exigirAcao('anuncios');
  const x = await conexao(c);
  if (!x) return ir('erro', 'Conecte a conta de anúncios antes.');
  // Confere na Meta: o que vem do formulário não decide nada sozinho.
  const r = await contasDoToken(x.token);
  if (!r.ok) return ir('erro', r.erro);
  const conta = r.contas.find((a) => a.id === f.get('conta'));
  const pagina = r.paginas.find((p) => p.id === f.get('pagina'));
  if (!conta || !pagina) return ir('erro', 'Escolha a conta e a Página.');
  if (conta.moeda !== 'BRL') return ir('erro', `A conta ${conta.nome} cobra em ${conta.moeda}. Use uma conta de anúncios em reais.`);
  const ig = String((await c.db.doc('config/perfil').get()).get('igUserId') ?? '');
  if (ig && pagina.igId !== ig) return ir('erro', `A Página ${pagina.nome} está ligada a outro Instagram. Ligue a Página ao perfil desta marca e tente de novo.`);
  await refConfig(c).update({ conta, pagina });
  ir('msg', 'Conta de anúncios pronta.');
}

/** Esquece o token. Os anúncios que estiverem ligados continuam na Meta: por isso pede para pausar antes. */
export async function desconectarAnuncios(): Promise<void> {
  const c = await exigirAcao('anuncios');
  const ativos = (await c.db.collection('anuncios').where('estado', '==', 'ativo').get()).docs.filter((d) => String(d.get('fim')) > new Date().toISOString());
  if (ativos.length) return ir('erro', 'Pause os anúncios ligados antes de desconectar.');
  await refConfig(c).delete();
  ir('msg', 'Conta de anúncios desconectada.');
}

export async function procurarCidade(q: string): Promise<R<{ cidades: { chave: string; nome: string }[] }>> {
  const c = await exigirAcao('anuncios');
  const x = await conexao(c);
  const t = String(q).trim().slice(0, 60);
  if (!x || t.length < 2) return { ok: true, cidades: [] };
  return buscarCidades(x.token, t);
}

export async function criarAnuncio(_: { erro: string } | null, f: FormData): Promise<{ erro: string } | null> {
  const c = await exigirAcao('anuncios');
  const x = await conexao(c);
  if (!x?.cfg.conta || !x.cfg.pagina) return { erro: 'Conecte a conta de anúncios antes.' };
  const t = (k: string) => String(f.get(k) ?? '').trim();
  if (f.get('categoria') !== 'on') return { erro: 'Confirme que o anúncio não é de emprego, imóvel, crédito ou política: a Meta tem regras próprias para eles.' };
  const item = t('item');
  const post = /^\d{1,9}$/.test(item) ? await c.db.collection('itens').doc(item).get() : null;
  const titulo = String(post?.get('tema') || `Post ${item}`).slice(0, 80);
  const pedido = {
    objetivo: t('objetivo') as ObjetivoAnuncio,
    mediaId: post?.get('status') === 'PUBLICADO' ? String(post.get('igMediaId') ?? '') : '',
    nome: `postAI #${item} ${titulo}`.slice(0, 120),
    verba: Number(t('verba').replace(',', '.')),
    dias: Number(t('dias')),
    cidade: { chave: t('cidadeChave'), nome: t('cidadeNome').slice(0, 80) },
    raioKm: Number(t('raioKm')),
  };
  const erro = validarPedido(pedido);
  if (erro) return { erro };
  const r = await criarNaMeta(x.token, { conta: x.cfg.conta, pagina: x.cfg.pagina }, pedido);
  if (!r.ok) return { erro: r.erro };
  const { ok: _ok, ...ids } = r;
  const doc: Omit<Anuncio, 'id'> = { item, titulo, objetivo: pedido.objetivo, verba: pedido.verba, dias: pedido.dias, cidade: pedido.cidade.nome, raioKm: pedido.raioKm, estado: 'pausado', ...ids, criadoEm: new Date().toISOString(), criadoPor: c.email, ligadoEm: null, fim: null };
  await c.db.collection('anuncios').doc(ids.campanhaId).set(doc);
  return ir('msg', 'Anúncio criado e pausado. Confira e ligue quando quiser: até lá, nada é cobrado.');
}

async function lerAnuncio(c: Contexto, id: string): Promise<Anuncio | null> {
  if (!/^\d{5,30}$/.test(String(id))) return null;
  const d = await c.db.collection('anuncios').doc(String(id)).get();
  return d.exists ? { ...(d.data() as Anuncio), id: d.id } : null;
}

/** `total`: o valor com imposto que apareceu na confirmação. Diferente do gravado, recusa. */
export async function ligarAnuncio({ id, total }: { id: string; total: number }): Promise<R> {
  const c = await exigirAcao('anuncios');
  const [x, a] = await Promise.all([conexao(c), lerAnuncio(c, id)]);
  if (!x || !a) return { ok: false, erro: 'Anúncio não encontrado.' };
  if (total !== totalComImposto(a.verba)) return { ok: false, erro: 'O valor mudou. Recarregue a página e confira de novo.' };
  if (a.fim && a.fim <= new Date().toISOString()) return { ok: false, erro: 'O prazo deste anúncio acabou. Crie outro.' };
  const r = await ligarNaMeta(x.token, a);
  if (!r.ok) return { ok: false, erro: `${r.erro} Ele continua pausado e não gasta.` };
  const em = new Date().toISOString();
  await c.db.collection('anuncios').doc(a.id).update({ estado: 'ativo', fim: r.fim, ligadoEm: a.ligadoEm ?? em, ligadoPor: c.email });
  revalidatePath('/anuncios');
  return { ok: true, msg: 'Anúncio ligado. A Meta costuma revisar antes de mostrar.' };
}

export async function pausarAnuncio(id: string): Promise<R> {
  const c = await exigirAcao('anuncios');
  const [x, a] = await Promise.all([conexao(c), lerAnuncio(c, id)]);
  if (!x || !a) return { ok: false, erro: 'Anúncio não encontrado.' };
  const r = await pausarNaMeta(x.token, a.campanhaId);
  if (!r.ok) return { ok: false, erro: `${r.erro} O anúncio pode continuar ligado: pause no Gerenciador de Anúncios da Meta.` };
  await c.db.collection('anuncios').doc(a.id).update({ estado: 'pausado' });
  revalidatePath('/anuncios');
  return { ok: true, msg: 'Anúncio pausado. Nada mais é cobrado.' };
}
