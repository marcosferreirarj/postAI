/**
 * Quem está usando o painel e em que marca. Toda página e Server Action passa por `exigirContexto` ou `exigirAcao`, e
 * todo dado sai de `banco()`, que já vem preso à marca da sessão.
 */
import 'server-only';

import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import type { DecodedIdToken } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import { loginDeAdmin } from '@/lib/acesso';
import { bancoDaMarca, type BancoMarca } from '@/lib/bancoMarca';
import { CLIENTE_PRINCIPAL, MARCA_PRINCIPAL, PRINCIPAL, pode, type Cliente, type Marca, type Recurso } from '@/lib/clientes';
import { dbAdmin } from '@/lib/firebase/admin';
import { lerSessao, permitidos } from '@/lib/firebase/sessao';
import { VERSAO_TERMOS } from '@/lib/termos';

export const COOKIE_MARCA = 'postai-marca';
/** Cliente que o admin está vendo, só para leitura. */
export const COOKIE_VER_COMO = 'postai-ver-como';

export interface Contexto {
  email: string;
  cliente: Cliente;
  marca: Marca;
  marcas: Marca[];
  db: BancoMarca;
  /** Admin vendo como o cliente: nada grava. */
  leitura: boolean;
}

/** Cliente e marcas pelo id; `null` se não existe. O canal dark não lê nada do banco. */
export async function lerCliente(id: string, db: Firestore = dbAdmin()): Promise<{ cliente: Cliente; marcas: Marca[] } | null> {
  if (id === PRINCIPAL) return { cliente: CLIENTE_PRINCIPAL, marcas: [MARCA_PRINCIPAL] };
  const [c, m] = await Promise.all([db.collection('clientes').doc(id).get(), db.collection('marcas').where('clienteId', '==', id).get()]);
  // Sem limites gravados não entra: só o canal dark roda sem teto.
  if (!c.exists || !c.get('limites') || c.get('exclusao')) return null;
  return {
    cliente: { ...(c.data() as Cliente), id: c.id },
    marcas: m.docs.map((d) => ({ ...(d.data() as Marca), id: d.id })).sort((a, b) => a.criadaEm.localeCompare(b.criadaEm)),
  };
}

/** Cliente do e-mail: os do dono caem no canal dark; os outros, no que `usuarios/{email}` disser. */
export async function clienteDoEmail(email: string): Promise<string | null> {
  if (permitidos().includes(email)) return PRINCIPAL;
  const u = await dbAdmin().collection('usuarios').doc(email).get();
  return (u.get('clienteId') as string | undefined) ?? null;
}

async function montar(jar: Awaited<ReturnType<typeof cookies>>): Promise<Contexto | null> {
  const claims = await lerSessao();
  if (!claims) return null;
  const email = claims.email!.toLowerCase();
  const verComo = jar.get(COOKIE_VER_COMO)?.value;
  const leitura = !!verComo && /^[a-z0-9-]{1,40}$/.test(verComo) && (await ehAdmin(claims));
  const id = leitura ? verComo! : await clienteDoEmail(email);
  const c = id ? await lerCliente(id) : null;
  if (!c?.marcas.length) return null;
  const marca = c.marcas.find((m) => m.id === jar.get(COOKIE_MARCA)?.value) ?? c.marcas[0]!;
  return { email, cliente: c.cliente, marcas: c.marcas, marca, leitura, db: bancoDaMarca(dbAdmin(), { id: marca.id, limites: c.cliente.limites }) };
}

// O objeto de cookies é um por requisição (o `cache` do React não vale dentro de Server Action).
const daRequisicao = new WeakMap<object, Promise<Contexto | null>>();

export async function lerContexto(): Promise<Contexto | null> {
  const jar = await cookies();
  let p = daRequisicao.get(jar);
  if (!p) daRequisicao.set(jar, (p = montar(jar)));
  return p;
}

/** Contexto de quem pode usar o painel agora: bloqueado vê só o aviso, e cliente novo aceita os termos antes. */
export async function exigirContexto(recurso?: Recurso): Promise<Contexto> {
  const c = await lerContexto();
  if (!c) redirect('/login');
  if (c.cliente.id !== PRINCIPAL && !c.leitura) {
    if (c.cliente.status === 'bloqueado') redirect('/bloqueado');
    if (c.cliente.aceite?.versao !== VERSAO_TERMOS) redirect('/aceite');
  }
  if (recurso && !pode(c.cliente, recurso)) redirect('/');
  return c;
}

/** Banco da marca da sessão. */
export const banco = async (): Promise<BancoMarca> => (await exigirContexto()).db;

/** Endereço completo do painel nesta requisição: retornos de login e pagamento e links para mandar a alguém. */
export async function enderecoDoPainel(caminho: string): Promise<string> {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3001';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${proto}://${host}${caminho}`;
}

/** Volta para a página de onde veio a ação, com o aviso. */
async function recusar(erro: string): Promise<never> {
  const de = (await headers()).get('referer');
  const u = new URL(de && URL.canParse(de) ? de : 'http://x/');
  u.searchParams.delete('msg');
  u.searchParams.set('erro', erro);
  redirect(u.pathname + u.search);
}

/** Primeira linha de toda Server Action do painel. `recurso`: o que o tipo do cliente precisa ter. */
export async function exigirAcao(recurso?: Recurso): Promise<Contexto> {
  const c = await exigirContexto();
  if (c.leitura) await recusar('Você está vendo como o cliente: nada é gravado neste modo.');
  if (recurso && !pode(c.cliente, recurso)) await recusar('O seu plano não inclui este recurso.');
  return c;
}

/** Só o login: para o aceite dos termos e o pagamento, que valem também para quem ainda não aceitou ou está bloqueado. */
export async function exigirLogin(): Promise<Contexto> {
  const c = await lerContexto();
  if (!c) redirect('/login');
  if (c.leitura) redirect('/');
  return c;
}

/** Sessão do Google de um e-mail cadastrado em `admins` (gravado só por scripts/admins.mjs). */
export const ehAdmin = async (claims: DecodedIdToken): Promise<boolean> => loginDeAdmin(claims) && (await dbAdmin().collection('admins').doc(claims.email!.toLowerCase()).get()).exists;

/** Primeira linha de toda página e ação do /admin. */
export async function exigirAdmin(): Promise<{ email: string; db: Firestore }> {
  const claims = await lerSessao();
  if (!claims || !(await ehAdmin(claims))) redirect('/admin/entrar');
  return { email: claims.email!.toLowerCase(), db: dbAdmin() };
}
