/**
 * Assinatura mensal no Mercado Pago (`/preapproval`): criar, conferir e cancelar. O painel confere na volta do pagamento
 * e o processador, de hora em hora; não há webhook. A verdade do acesso é `clientes/{id}.pagoAte` (lib/cobranca.ts).
 */
import type { Firestore } from 'firebase-admin/firestore';
import { NOME_STATUS, type Cliente } from './clientes.ts';
import { hojeSp, situacaoDevida } from './cobranca.ts';
import type { ConfigSaas } from './gestaoClientes.ts';

const API = 'https://api.mercadopago.com';

type R<T> = ({ ok: true } & T) | { ok: false; erro: string };

async function mp(token: string, caminho: string, o: { metodo?: 'POST' | 'PUT'; corpo?: object; chave?: string } = {}): Promise<R<{ json: Record<string, unknown> }>> {
  try {
    const r = await fetch(API + caminho, {
      method: o.metodo ?? 'GET',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(o.chave ? { 'x-idempotency-key': o.chave } : {}) },
      ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    const json = ((await r.json().catch(() => null)) ?? {}) as Record<string, unknown>;
    return r.ok ? { ok: true, json } : { ok: false, erro: `Mercado Pago HTTP ${r.status}: ${String(json.message ?? json.error ?? '').slice(0, 200)}` };
  } catch {
    return { ok: false, erro: 'Mercado Pago sem resposta: tente de novo.' };
  }
}

/** Confere o token; devolve o apelido da conta que recebe. */
export async function testarTokenMp(token: string): Promise<R<{ conta: string }>> {
  const r = await mp(token, '/users/me');
  return r.ok ? { ok: true, conta: String(r.json.nickname ?? r.json.id ?? '') } : r;
}

export async function criarAssinaturaMp(token: string, d: { clienteId: string; email: string; valor: number; nome: string; volta: string; chave: string }): Promise<R<{ id: string; url: string }>> {
  const r = await mp(token, '/preapproval', {
    metodo: 'POST',
    chave: d.chave,
    corpo: {
      reason: `postAI: plano ${d.nome}`.slice(0, 60),
      external_reference: d.clienteId,
      payer_email: d.email,
      auto_recurring: { frequency: 1, frequency_type: 'months', transaction_amount: d.valor, currency_id: 'BRL' },
      back_url: d.volta,
      status: 'pending',
    },
  });
  if (!r.ok) return r;
  const { id, init_point: url } = r.json;
  // O endereço vira redirecionamento do navegador: só aceita o do Mercado Pago.
  if (typeof id !== 'string' || typeof url !== 'string' || !/^https:\/\/([\w-]+\.)*mercadopago\.com(\.br)?\//.test(url)) return { ok: false, erro: 'O Mercado Pago respondeu sem o link de pagamento.' };
  return { ok: true, id, url };
}

export async function cancelarAssinaturaMp(token: string, id: string): Promise<R<object>> {
  const r = await mp(token, `/preapproval/${encodeURIComponent(id)}`, { metodo: 'PUT', corpo: { status: 'cancelled' } });
  return r.ok ? { ok: true } : r;
}

/** Mesmo dia do mês seguinte; 31 de janeiro vira 28 (ou 29) de fevereiro. */
export function maisUmMes(dia: string): string {
  const [a, m, d] = dia.split('-').map(Number) as [number, number, number];
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

interface CobrancaMp {
  debit_date?: string;
  payment?: { status?: string };
}
/** Cada cobrança aprovada cobre um mês a partir da data dela; vale a mais nova. Estornada ou recusada não conta. */
export function pagoAteDasCobrancas(cobrancas: CobrancaMp[]): string | null {
  const dias = cobrancas.flatMap((c) => (c.payment?.status === 'approved' && c.debit_date ? [hojeSp(new Date(c.debit_date))] : [])).sort();
  return dias.length ? maisUmMes(dias.at(-1)!) : null;
}

export async function lerAssinaturaMp(token: string, id: string): Promise<R<{ status: string; referencia: string; pagoAte: string | null }>> {
  const a = await mp(token, `/preapproval/${encodeURIComponent(id)}`);
  if (!a.ok) return a;
  const c = await mp(token, `/authorized_payments/search?preapproval_id=${encodeURIComponent(id)}&limit=15`);
  if (!c.ok) return c;
  // No máximo 15 por página e sem ordem documentada: lê a primeira e a última.
  let lista = (c.json.results as CobrancaMp[] | undefined) ?? [];
  const total = Number((c.json.paging as { total?: number } | undefined)?.total ?? 0);
  if (total > 15) {
    const f = await mp(token, `/authorized_payments/search?preapproval_id=${encodeURIComponent(id)}&limit=15&offset=${total - 15}`);
    if (!f.ok) return f;
    lista = lista.concat((f.json.results as CobrancaMp[] | undefined) ?? []);
  }
  return { ok: true, status: String(a.json.status ?? ''), referencia: String(a.json.external_reference ?? ''), pagoAte: pagoAteDasCobrancas(lista) };
}

/**
 * Traz a situação do Mercado Pago para o cadastro. `pagoAte` só cresce: um Pix manual mais longo continua valendo. No
 * primeiro pagamento de quem estava em teste, os limites passam a ser os do plano. Devolve o cliente atualizado.
 */
export async function conferirAssinatura(db: Firestore, clienteId: string, token: string, planos: ConfigSaas['planos'], agora = new Date()): Promise<R<{ cliente: Cliente; mudou: boolean }>> {
  const ref = db.collection('clientes').doc(clienteId);
  const id = ((await ref.get()).data() as Cliente | undefined)?.assinatura?.id;
  if (!id) return { ok: false, erro: 'Sem assinatura.' };
  const a = await lerAssinaturaMp(token, id);
  if (!a.ok) return a;
  if (a.referencia !== clienteId) return { ok: false, erro: 'A assinatura é de outro cliente.' };
  return db.runTransaction(async (t) => {
    const [doc, marcas] = await Promise.all([t.get(ref), t.get(db.collection('marcas').where('clienteId', '==', clienteId))]);
    const c = { ...(doc.data() as Cliente), id: clienteId };
    if (c.assinatura?.id !== id || c.exclusao) return { ok: true as const, cliente: c, mudou: false };
    const novo = { ...c, assinatura: { ...c.assinatura, status: a.status }, pagoAte: [c.pagoAte ?? '', a.pagoAte ?? ''].sort().at(-1) || null };
    const emTeste = c.status === 'teste' || c.motivoBloqueio === 'teste';
    if (a.pagoAte && emTeste && c.tipo !== 'canal_dark') {
      const { preco: _, ...plano } = planos[c.tipo];
      novo.limites = { ...plano, marcas: Math.max(plano.marcas, marcas.docs.length) };
    }
    Object.assign(novo, situacaoDevida(novo, hojeSp(agora)) ?? {});
    const textos = [
      c.assinatura.status !== a.status && `Assinatura: ${c.assinatura.status} → ${a.status}`,
      (c.pagoAte ?? null) !== novo.pagoAte && `Pago até: ${novo.pagoAte}`,
      c.status !== novo.status && `Situação: ${NOME_STATUS[c.status]} → ${NOME_STATUS[novo.status]}`,
    ].filter(Boolean);
    if (!textos.length) return { ok: true as const, cliente: c, mudou: false };
    const { assinatura, pagoAte, limites, status, motivoBloqueio = null } = novo;
    t.update(ref, { assinatura, pagoAte, limites, status, motivoBloqueio });
    if (limites && limites.tetoIa !== c.limites?.tetoIa) for (const m of marcas.docs) t.set(db.doc(`marcas/${m.id}/config/orcamento`), { teto: limites.tetoIa }, { merge: true });
    t.set(ref.collection('historico').doc(), { texto: textos.join('; '), por: 'Mercado Pago', em: agora.toISOString() });
    return { ok: true as const, cliente: novo, mudou: true };
  });
}

/** Cancela no Mercado Pago e, só depois, no cadastro. Mensagem de erro, ou `null`. */
export async function cancelarAssinatura(db: Firestore, clienteId: string, token: string | undefined, por: string): Promise<string | null> {
  const ref = db.collection('clientes').doc(clienteId);
  const a = ((await ref.get()).data() as Cliente | undefined)?.assinatura;
  if (!a || a.status === 'cancelled') return 'Não há assinatura ativa.';
  if (!token) return 'Falta a chave do Mercado Pago no servidor.';
  const r = await cancelarAssinaturaMp(token, a.id);
  if (!r.ok) return `A assinatura não foi cancelada: ${r.erro}`;
  await ref.update({ 'assinatura.status': 'cancelled' });
  await ref.collection('historico').doc().set({ texto: 'Assinatura cancelada', por, em: new Date().toISOString() });
  return null;
}
