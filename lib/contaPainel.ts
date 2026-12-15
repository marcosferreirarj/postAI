/**
 * O que o próprio cliente muda fora das coleções da marca dele: aceite dos termos, marca nova, link do WhatsApp, uso por
 * marca e assinatura. Por isso usa o banco global; toda função recebe o contexto da sessão e só toca no cliente dele.
 */
import 'server-only';

import { bancoDaMarca, type BancoMarca } from '@/lib/bancoMarca';
import { lerChaves } from '@/lib/chavesPainel';
import { PRINCIPAL, type Cliente, type Limites } from '@/lib/clientes';
import type { Contexto } from '@/lib/contexto';
import { dbAdmin } from '@/lib/firebase/admin';
import { permitidos } from '@/lib/firebase/sessao';
import { abrirTeste, criarMarca, lerConfigSaas, type ConfigSaas } from '@/lib/gestaoClientes';
import { USO_VAZIO, type UsoMes } from '@/lib/limites';
import { validarLink, type LinkWhatsapp } from '@/lib/linkWhatsapp';
import { cancelarAssinatura, cancelarAssinaturaMp, conferirAssinatura, criarAssinaturaMp } from '@/lib/mercadoPago';
import { competencia } from '@/lib/orcamento';
import type { Perfil } from '@/lib/tipos';
import { VERSAO_TERMOS } from '@/lib/termos';

/** Banco de outra marca do mesmo cliente. */
export function bancoDe(c: Contexto, marcaId: string): BancoMarca {
  if (!c.marcas.some((m) => m.id === marcaId)) throw new Error('Marca de outro cliente.');
  return bancoDaMarca(dbAdmin(), { id: marcaId, limites: c.cliente.limites });
}

/** Grava versão, data e e-mail de quem aceitou; cada aceite fica também na lista `aceites`. */
export async function aceitarTermos(c: Contexto): Promise<void> {
  if (c.cliente.id === PRINCIPAL) return;
  const aceite = { versao: VERSAO_TERMOS, em: new Date().toISOString(), email: c.email };
  const ref = dbAdmin().collection('clientes').doc(c.cliente.id);
  const lote = dbAdmin().batch();
  lote.update(ref, { aceite });
  lote.set(ref.collection('aceites').doc(), aceite);
  await lote.commit();
}

export const criarMarcaDaSessao = (c: Contexto, nome: string) => criarMarca(dbAdmin(), c.cliente.id, nome, c.email);

export const planosDoSite = (): Promise<ConfigSaas> => lerConfigSaas(dbAdmin());

export interface UsoDaMarca {
  id: string;
  nome: string;
  uso: UsoMes;
  instagram: string;
}
export async function usoPorMarca(c: Contexto, agora = new Date()): Promise<UsoDaMarca[]> {
  return Promise.all(
    c.marcas.map(async (m) => {
      const b = bancoDe(c, m.id);
      const [uso, perfil] = await Promise.all([b.doc(`usoMes/${competencia(agora)}`).get(), b.doc('config/perfil').get()]);
      const p = perfil.data() as Partial<Perfil> | undefined;
      return { id: m.id, nome: m.nome, uso: { ...USO_VAZIO, ...(uso.data() as Partial<UsoMes> | undefined) }, instagram: p?.tokenCifrado ? (p.username ?? '') : '' };
    }),
  );
}

/** Link da marca, o endereço público dele e os cliques por dia dos últimos 30 dias. */
export async function lerLink(c: Contexto): Promise<{ link: LinkWhatsapp | null; url: string | null; cliques: { dia: string; total: number; porPost: Record<string, number> }[] }> {
  const [s, dias] = await Promise.all([dbAdmin().collection('links').where('marca', '==', c.marca.id).limit(1).get(), c.db.collection('cliquesLink').orderBy('dia', 'desc').limit(30).get()]);
  const d = s.docs[0];
  const base = process.env.WORKER_URL?.replace(/\/+$/, '');
  return {
    link: d ? ({ ...d.data(), slug: d.id } as LinkWhatsapp) : null,
    url: d && base ? `${base}/w/${d.id}` : null,
    cliques: dias.docs.map((x) => {
      const { dia, total, ...resto } = x.data() as { dia: string; total?: number } & Record<string, unknown>;
      return { dia, total: total ?? 0, porPost: Object.fromEntries(Object.entries(resto).flatMap(([k, v]) => (/^p\d+$/.test(k) ? [[k.slice(1), Number(v)]] : []))) };
    }),
  };
}

/** Um link por marca; o endereço é único no sistema e trocar libera o antigo. */
export async function salvarLink(c: Contexto, entrada: LinkWhatsapp): Promise<string | null> {
  const v = validarLink(entrada);
  if (!v.ok) return v.erro;
  const g = dbAdmin();
  return g.runTransaction(async (t) => {
    const novo = g.collection('links').doc(v.link.slug);
    const [d, atuais] = await Promise.all([t.get(novo), t.get(g.collection('links').where('marca', '==', c.marca.id))]);
    if (d.exists && d.get('marca') !== c.marca.id) return 'Este endereço já está em uso. Escolha outro.';
    for (const a of atuais.docs) if (a.id !== v.link.slug) t.delete(a.ref);
    t.set(novo, { marca: c.marca.id, telefone: v.link.telefone, mensagem: v.link.mensagem, em: new Date().toISOString() });
    return null;
  });
}

/* ---------- Assinatura ---------- */

/** Plano, mensalidade e situação de agora. Com pagamento em andamento, confere no Mercado Pago antes de responder. */
export async function assinaturaDaSessao(c: Contexto): Promise<{ cliente: Cliente; preco: number; plano: Limites; ligada: boolean; erro: string | null }> {
  const [cfg, chaves] = await Promise.all([planosDoSite(), lerChaves()]);
  const mp = chaves.mercadoPago;
  let { cliente } = c;
  let erro: string | null = null;
  if (mp && cliente.assinatura && cliente.assinatura.status !== 'cancelled') {
    const r = await conferirAssinatura(dbAdmin(), cliente.id, mp.token, cfg.planos);
    if (r.ok) cliente = r.cliente;
    else erro = r.erro;
  }
  const p = cfg.planos[cliente.tipo === 'agencia' ? 'agencia' : 'loja'];
  const emTeste = cliente.status === 'teste' || cliente.motivoBloqueio === 'teste';
  const preco = cliente.preco ?? p.preco;
  return { cliente, preco, plano: emTeste ? p : cliente.limites!, ligada: !!mp && preco > 0 && cliente.motivoBloqueio !== 'admin', erro };
}

/** Cria a assinatura e devolve o endereço de pagamento. Pedido repetido pelo mesmo valor reaproveita o que já existe. */
export async function assinarPlano(c: Contexto, email: string, volta: string): Promise<{ ok: true; url: string } | { ok: false; erro: string }> {
  const { cliente, preco, ligada, erro } = await assinaturaDaSessao(c);
  const mp = (await lerChaves()).mercadoPago;
  if (c.cliente.id === PRINCIPAL || !mp || !ligada) return { ok: false, erro: 'O pagamento pelo site não está ligado. Fale com o suporte.' };
  if (erro) return { ok: false, erro: 'O Mercado Pago não respondeu agora. Tente de novo em alguns minutos.' };
  const a = cliente.assinatura;
  if (a?.status === 'authorized') return { ok: false, erro: 'Você já tem uma assinatura ativa.' };
  if (a?.status === 'pending' && a.valor === preco && a.url && a.email === email) return { ok: true, url: a.url };
  const r = await criarAssinaturaMp(mp.token, { clienteId: cliente.id, email, valor: preco, nome: cliente.tipo === 'agencia' ? 'Agência' : 'Loja', volta, chave: `${cliente.id}-${a?.id ?? 'nova'}-${preco}-${email}`.slice(0, 200) });
  if (!r.ok) return r;
  await dbAdmin().collection('clientes').doc(cliente.id).update({ assinatura: { id: r.id, status: 'pending', valor: preco, url: r.url, email } });
  // Uma assinatura por cliente: a que ficou sem pagar não pode ser paga depois por engano.
  if (a && a.status !== 'cancelled' && a.id !== r.id) await cancelarAssinaturaMp(mp.token, a.id);
  return { ok: true, url: r.url };
}

/** Mensagem de erro, ou `null`. Cancela no Mercado Pago primeiro: sem isso a cobrança continuaria. */
export async function cancelarPlano(c: Contexto): Promise<string | null> {
  return cancelarAssinatura(dbAdmin(), c.cliente.id, (await lerChaves()).mercadoPago?.token, c.email);
}

/* ---------- Cadastro aberto ---------- */

/** Conta de teste criada pela própria pessoa em /criar-conta; o acesso só começa pelo link que vai para o e-mail. */
export const abrirConta = (d: { nome: string; email: string; whatsapp: string }) => abrirTeste(dbAdmin(), d, permitidos());
