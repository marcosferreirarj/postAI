'use server';

/** Marcas, link do WhatsApp, marca aberta no painel e o "Ver como o cliente" do admin. */

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { linkDeAprovacao } from '@/lib/aprovacaoPublica';
import { criarMarcaDaSessao, salvarLink } from '@/lib/contaPainel';
import { COOKIE_MARCA, COOKIE_VER_COMO, exigirAcao, exigirContexto } from '@/lib/contexto';

/** Só guarda a escolha: a cada requisição ela é conferida contra as marcas do cliente da sessão. */
export async function trocarMarca(id: string): Promise<void> {
  const c = await exigirContexto();
  if (!c.marcas.some((m) => m.id === id)) redirect('/?erro=' + encodeURIComponent('Essa marca não é sua.'));
  (await cookies()).set(COOKIE_MARCA, id, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 31_536_000 });
  redirect('/');
}

export async function sairDoVerComo(): Promise<void> {
  const c = await exigirContexto();
  const jar = await cookies();
  jar.delete(COOKIE_VER_COMO);
  jar.delete(COOKIE_MARCA);
  redirect(c.leitura ? `/admin/clientes/${c.cliente.id}` : '/');
}

export async function novaMarca(f: FormData): Promise<void> {
  const c = await exigirAcao('marcas');
  const r = await criarMarcaDaSessao(c, String(f.get('nome') ?? ''));
  if (!r.ok) redirect('/marcas?erro=' + encodeURIComponent(r.erro));
  revalidatePath('/', 'layout');
  redirect('/marcas?msg=' + encodeURIComponent('Marca criada. Abra para conectar o Instagram e contar sobre o negócio.'));
}

/** Link do WhatsApp da marca, para a bio do Instagram. */
export async function salvarLinkWhatsapp(f: FormData): Promise<void> {
  const c = await exigirAcao('link_whatsapp');
  const t = (k: string) => String(f.get(k) ?? '');
  const erro = await salvarLink(c, { slug: t('slug'), telefone: t('telefone'), mensagem: t('mensagem') });
  redirect('/configuracoes?aba=whatsapp&' + (erro ? 'erro=' + encodeURIComponent(erro) : 'msg=' + encodeURIComponent('Link salvo. Copie e cole na bio do Instagram.')));
}

/** Link público para o cliente da agência aprovar este post (7 dias). */
export async function gerarLinkAprovacao(codigo: number): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  const c = await exigirAcao('link_aprovacao');
  if (!Number.isSafeInteger(codigo) || codigo < 1) return { ok: false, erro: 'Pedido inválido.' };
  const d = await c.db.collection('itens').doc(String(codigo)).get();
  if (d.get('status') !== 'PENDENTE_APROVACAO') return { ok: false, erro: `O item ${codigo} não está mais esperando aprovação.` };
  if ((d.get('versoes') as unknown[] | undefined)?.length && !d.get('versaoEscolhida')) return { ok: false, erro: 'Escolha a versão A ou B antes de mandar o link.' };
  const url = await linkDeAprovacao(c, codigo);
  return url ? { ok: true, url } : { ok: false, erro: 'MIDIA_SEGREDO não configurado no servidor.' };
}
