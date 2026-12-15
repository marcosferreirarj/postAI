'use server';

/** Ações do /admin. Cada uma confere de novo se é admin: a tela não é a guarda. */

import { FieldValue } from 'firebase-admin/firestore';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { lerChaves } from '@/lib/chavesPainel';
import { PRINCIPAL, validarLimites, type Limites, type StatusCliente } from '@/lib/clientes';
import { COOKIE_MARCA, COOKIE_VER_COMO, exigirAdmin } from '@/lib/contexto';
import { cifrar } from '@/lib/cripto';
import { authAdmin } from '@/lib/firebase/admin';
import { apagarConta, convidar, criarConta } from '@/lib/firebase/senha';
import { permitidos } from '@/lib/firebase/sessao';
import { criarCliente, criarMarca, editarCliente, pedirExclusao, type ConfigSaas, type DadosCliente } from '@/lib/gestaoClientes';
import { cancelarAssinatura, testarTokenMp } from '@/lib/mercadoPago';

const texto = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const numero = (f: FormData, k: string) => (texto(f, k) ? Number(texto(f, k).replace(',', '.')) : NaN);
const volta = (url: string, k: 'msg' | 'erro', t: string): never => redirect(`${url}?${k}=${encodeURIComponent(t)}`);

const limites = (f: FormData, p = ''): Limites => ({
  posts: numero(f, p + 'posts'),
  reels: numero(f, p + 'reels'),
  refacoes: numero(f, p + 'refacoes'),
  // Loja tem sempre uma marca, e o campo nem aparece.
  marcas: numero(f, p + 'marcas') || 1,
  tetoIa: numero(f, p + 'tetoIa'),
  anuncios: f.get(p + 'anuncios') === 'on',
});
const dados = (f: FormData): DadosCliente => ({
  nome: texto(f, 'nome'),
  tipo: texto(f, 'tipo') as DadosCliente['tipo'],
  email: texto(f, 'email'),
  whatsapp: texto(f, 'whatsapp'),
  status: texto(f, 'status') as StatusCliente,
  limites: limites(f),
  testeAte: texto(f, 'testeAte') || null,
  pagoAte: texto(f, 'pagoAte') || null,
  preco: texto(f, 'preco') ? numero(f, 'preco') : null,
});

type Estado = { erro: string } | null;

export async function novoCliente(_: Estado, f: FormData): Promise<Estado> {
  const { db, email: por } = await exigirAdmin();
  const r = await criarCliente(db, dados(f), por, permitidos());
  if (!r.ok) return { erro: r.erro };
  const url = `/admin/clientes/${r.id}`;
  return (await convidar(r.email))
    ? volta(url, 'msg', 'Cliente criado. O link para criar a senha foi para o e-mail dele.')
    : volta(url, 'erro', 'Cliente criado, mas o e-mail do convite não saiu. Use "Reenviar convite" ou copie o link.');
}

export async function salvarCliente(_: Estado, f: FormData): Promise<Estado> {
  const { db, email: por } = await exigirAdmin();
  const id = texto(f, 'id');
  const r = await editarCliente(db, id, dados(f), por, permitidos());
  if (!r.ok) return { erro: r.erro };
  const url = `/admin/clientes/${id}`;
  if (r.emailAntigo) {
    await apagarConta(r.emailAntigo).catch((e) => console.error(`conta antiga: ${String(e)}`));
    if (!(await convidar(texto(f, 'email').toLowerCase()))) volta(url, 'erro', 'Salvo, mas o convite do e-mail novo não saiu. Use "Reenviar convite".');
  }
  return volta(url, 'msg', r.mudou ? (r.emailAntigo ? 'Salvo. O convite foi para o e-mail novo.' : 'Salvo. No processador, vale em até 15 minutos.') : 'Nada mudou.');
}

type Banco = Awaited<ReturnType<typeof exigirAdmin>>['db'];
/** E-mail de acesso do cliente; `null` se não existe. */
async function emailDe(db: Banco, id: string): Promise<string | null> {
  if (id === PRINCIPAL) return null;
  return (await db.collection('usuarios').where('clienteId', '==', id).limit(1).get()).docs[0]?.id ?? null;
}

export async function reenviarConvite(id: string): Promise<{ ok: true; msg: string } | { ok: false; erro: string }> {
  const { db } = await exigirAdmin();
  const email = await emailDe(db, id);
  if (!email) return { ok: false, erro: 'Cliente sem e-mail de acesso.' };
  return (await convidar(email)) ? { ok: true, msg: `Link enviado para ${email}.` } : { ok: false, erro: 'O e-mail não saiu agora. Tente de novo ou copie o link.' };
}

/** Link da senha para o admin mandar ele mesmo (WhatsApp). Vale uma vez. */
export async function linkDoConvite(id: string): Promise<{ ok: true; link: string } | { ok: false; erro: string }> {
  const { db } = await exigirAdmin();
  const email = await emailDe(db, id);
  if (!email) return { ok: false, erro: 'Cliente sem e-mail de acesso.' };
  try {
    await criarConta(email);
    return { ok: true, link: await authAdmin().generatePasswordResetLink(email) };
  } catch (e) {
    return { ok: false, erro: `O Firebase não gerou o link: ${String(e).slice(0, 120)}` };
  }
}

export async function novaMarcaDoCliente(f: FormData): Promise<void> {
  const { db, email: por } = await exigirAdmin();
  const id = texto(f, 'id');
  const r = await criarMarca(db, id, texto(f, 'marca'), por);
  volta(`/admin/clientes/${id}`, r.ok ? 'msg' : 'erro', r.ok ? 'Marca criada.' : r.erro);
}

/** Abre o painel do cliente só para leitura: o cookie só vale enquanto a sessão for de admin. */
export async function verComo(f: FormData): Promise<void> {
  const { db } = await exigirAdmin();
  const id = texto(f, 'id');
  if (!/^[a-z0-9-]{1,40}$/.test(id) || !(await db.collection('clientes').doc(id).get()).exists) volta('/admin', 'erro', 'Cliente não encontrado.');
  const jar = await cookies();
  jar.delete(COOKIE_MARCA);
  jar.set(COOKIE_VER_COMO, id, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 3600 });
  redirect('/');
}

export async function excluirCliente(f: FormData): Promise<void> {
  const { db, email: por } = await exigirAdmin();
  const id = texto(f, 'id');
  const r = await pedirExclusao(db, id, texto(f, 'confirma'), por);
  if (!r.ok) return volta(`/admin/clientes/${id}`, 'erro', r.erro);
  for (const e of r.emails) await apagarConta(e).catch((x) => console.error(`conta do excluído: ${String(x)}`));
  volta('/admin', 'msg', 'Acesso encerrado. Os dados e os arquivos são apagados em até 1 hora.');
}

/** Para as cobranças do cliente no Mercado Pago (antes de excluir, ou a pedido dele). */
export async function cancelarAssinaturaDoCliente(f: FormData): Promise<void> {
  const { db, email: por } = await exigirAdmin();
  const id = texto(f, 'id');
  const erro = await cancelarAssinatura(db, id, (await lerChaves()).mercadoPago?.token, por);
  volta(`/admin/clientes/${id}`, erro ? 'erro' : 'msg', erro ?? 'Assinatura cancelada. Não haverá novas cobranças.');
}

type Admin = Awaited<ReturnType<typeof exigirAdmin>>;
async function guardarChaves({ db, email: por }: Admin, campos: Record<string, unknown>, acao: string): Promise<void> {
  const em = new Date().toISOString();
  await db.doc('config/chaves').set({ ...campos, atualizadoEm: em }, { merge: true });
  await db.collection('auditoria').add({ acao, por, em });
}
const semCripto = (): never => volta('/admin/integracoes', 'erro', 'POSTAI_CHAVE_CRIPTO não configurada no servidor.');

/** Conta que recebe as assinaturas: confere o token no Mercado Pago antes de guardar. */
export async function salvarMercadoPago(f: FormData): Promise<void> {
  const admin = await exigirAdmin();
  const cripto = process.env.POSTAI_CHAVE_CRIPTO ?? semCripto();
  const token = texto(f, 'token');
  const r = await testarTokenMp(token);
  if (!r.ok) return volta('/admin/integracoes', 'erro', r.erro);
  await guardarChaves(admin, { mercadoPagoCifrado: cifrar(token, cripto) }, 'chave do Mercado Pago');
  volta('/admin/integracoes', 'msg', `Mercado Pago ligado na conta ${r.conta}. Confira os preços em Planos.`);
}

export async function salvarInstagramApp(f: FormData): Promise<void> {
  const admin = await exigirAdmin();
  const cripto = process.env.POSTAI_CHAVE_CRIPTO ?? semCripto();
  const [id, segredo] = [texto(f, 'id'), texto(f, 'segredo')];
  if (!/^\d{6,30}$/.test(id) || !/^[a-f0-9]{16,64}$/i.test(segredo)) return volta('/admin/integracoes', 'erro', 'ID (só números) ou chave secreta do app inválidos.');
  await guardarChaves(admin, { instagramId: id, instagramSegredoCifrado: cifrar(segredo, cripto) }, 'app da Meta');
  volta('/admin/integracoes', 'msg', 'App da Meta ligado. Teste a conexão com uma conta antes de avisar os clientes.');
}

export async function removerIntegracao(f: FormData): Promise<void> {
  const admin = await exigirAdmin();
  const campos: Record<string, string[]> = { mercadoPago: ['mercadoPagoCifrado'], instagram: ['instagramId', 'instagramSegredoCifrado'] };
  const lista = campos[texto(f, 'qual')];
  if (!lista) return volta('/admin/integracoes', 'erro', 'Pedido inválido.');
  await guardarChaves(admin, Object.fromEntries(lista.map((k) => [k, FieldValue.delete()])), `desligar ${texto(f, 'qual')}`);
  volta('/admin/integracoes', 'msg', 'Desligado.');
}

/** Valores que aparecem preenchidos ao criar um cliente e na assinatura. Não muda quem já existe. */
export async function salvarPlanos(f: FormData): Promise<void> {
  const { db, email: por } = await exigirAdmin();
  const planos = {} as ConfigSaas['planos'];
  for (const p of ['loja', 'agencia', 'teste'] as const) {
    const l = limites(f, `${p}.`);
    const preco = p === 'teste' ? 0 : numero(f, `${p}.preco`);
    const erro = validarLimites(l) ?? (preco >= 0 && preco <= 100_000 ? null : 'Preço inválido.');
    if (erro) volta('/admin/planos', 'erro', erro);
    planos[p] = { ...l, preco };
  }
  const testeDias = numero(f, 'testeDias');
  if (!Number.isInteger(testeDias) || testeDias < 1 || testeDias > 90) volta('/admin/planos', 'erro', 'Dias de teste: de 1 a 90.');
  const cadastroAberto = f.get('cadastroAberto') === 'on';
  await db.doc('saas/config').set({ planos, testeDias, cadastroAberto }, { merge: true });
  await db.collection('auditoria').add({ acao: 'planos', por, em: new Date().toISOString(), planos, testeDias, cadastroAberto });
  volta('/admin/planos', 'msg', 'Planos salvos. Valem para os próximos clientes.');
}
