// Assinatura no Mercado Pago, cadastro aberto e login com Instagram, com as APIs simuladas: nada sai para a rede.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { afterEach, test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { PLANOS_PADRAO } from '../lib/clientes.ts';
import { cifrar } from '../lib/cripto.ts';
import { CADASTROS_DIA, abrirTeste, criarCliente } from '../lib/gestaoClientes.ts';
import { trocarCodigoInstagram, urlAutorizacaoInstagram } from '../lib/instagramOauth.ts';
import { cancelarAssinatura, conferirAssinatura, criarAssinaturaMp, maisUmMes, pagoAteDasCobrancas } from '../lib/mercadoPago.ts';
import { usarBanco } from '../processador/firestore.ts';
import { esquecerMarcas } from '../processador/marcas.ts';
import { clientes } from '../processador/tarefas/clientes.ts';

const original = globalThis.fetch;
afterEach(() => void (globalThis.fetch = original));
/** Respostas por trecho da URL; devolve as chamadas feitas. */
const rede = (rotas) => {
  const feitas = [];
  globalThis.fetch = async (url, init = {}) => {
    feitas.push({ url: String(url), metodo: init.method ?? 'GET', corpo: init.body, cab: init.headers });
    const k = Object.keys(rotas).find((x) => String(url).includes(x));
    if (!k) throw new Error(`sem resposta para ${url}`);
    const v = typeof rotas[k] === 'function' ? rotas[k](init) : rotas[k];
    return Response.json(v.corpo ?? v, { status: v.http ?? 200 });
  };
  return feitas;
};
const { preco: _, ...TESTE } = PLANOS_PADRAO.teste;
const novo = (f, x = {}) => criarCliente(f, { nome: 'Padaria', tipo: 'loja', email: 'ze@p.com', whatsapp: '5521999998888', status: 'teste', limites: TESTE, testeAte: '2026-12-10', pagoAte: null, ...x }, 'adm');
const aprovada = (dia) => ({ debit_date: `${dia}T10:00:00.000-03:00`, payment: { status: 'approved' } });
const mpDe = (id, o = {}) => ({ '/authorized_payments/search': { paging: { total: 1 }, results: o.cobrancas ?? [] }, '/preapproval/': { id: 'pre1', status: o.status ?? 'authorized', external_reference: o.ref ?? id } });

test('datas: mês seguinte sem estourar, e só cobrança aprovada conta', () => {
  assert.equal(maisUmMes('2026-12-31'), '2027-01-31');
  assert.equal(maisUmMes('2027-01-31'), '2027-02-28');
  assert.equal(pagoAteDasCobrancas([aprovada('2026-11-13'), aprovada('2026-12-13'), { debit_date: '2027-01-13T10:00:00Z', payment: { status: 'rejected' } }, { debit_date: '2027-02-01T00:00:00Z' }]), '2027-01-13');
  assert.equal(pagoAteDasCobrancas([{ debit_date: '2026-12-13T10:00:00Z', payment: { status: 'refunded' } }]), null);
});

test('criar assinatura: corpo, chave contra repetição e endereço só do Mercado Pago', async () => {
  const d = { clienteId: 'c1', email: 'ze@p.com', valor: 197, nome: 'Loja', volta: 'https://x/assinatura', chave: 'k1' };
  const feitas = rede({ '/preapproval': { http: 201, corpo: { id: 'pre1', init_point: 'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=pre1' } } });
  assert.deepEqual(await criarAssinaturaMp('tok', d), { ok: true, id: 'pre1', url: 'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=pre1' });
  assert.equal(feitas[0].cab['x-idempotency-key'], 'k1');
  assert.deepEqual(JSON.parse(feitas[0].corpo).auto_recurring, { frequency: 1, frequency_type: 'months', transaction_amount: 197, currency_id: 'BRL' });
  rede({ '/preapproval': { id: 'pre1', init_point: 'https://mercadopago.com.br.golpe.com/x' } });
  assert.equal((await criarAssinaturaMp('tok', d)).ok, false);
});

test('primeiro pagamento: libera, troca os limites do teste pelos do plano; estranho e Pix manual mais longo', async () => {
  const f = new FakeFirestore();
  const { id } = await novo(f);
  await f.doc(`clientes/${id}`).update({ status: 'bloqueado', motivoBloqueio: 'teste', assinatura: { id: 'pre1', status: 'pending', valor: 197 } });
  rede(mpDe(id, { ref: 'outro', cobrancas: [aprovada('2026-12-13')] }));
  assert.equal((await conferirAssinatura(f, id, 't', PLANOS_PADRAO, new Date('2026-12-13T12:00:00Z'))).ok, false, 'assinatura de outro cliente não vale');
  rede(mpDe(id, { cobrancas: [aprovada('2026-12-13')] }));
  const r = await conferirAssinatura(f, id, 't', PLANOS_PADRAO, new Date('2026-12-13T12:00:00Z'));
  assert.ok(r.ok && r.mudou);
  const c = f.ler(`clientes/${id}`);
  assert.deepEqual([c.status, c.motivoBloqueio, c.pagoAte, c.assinatura.status, c.limites.posts], ['ativo', null, '2027-01-13', 'authorized', 12]);
  assert.equal(f.ler(`marcas/${id}/config/orcamento`).teto, PLANOS_PADRAO.loja.tetoIa);
  assert.equal((await conferirAssinatura(f, id, 't', PLANOS_PADRAO, new Date('2026-12-13T13:00:00Z'))).mudou, false);
  await f.doc(`clientes/${id}`).update({ pagoAte: '2027-06-01' });
  await conferirAssinatura(f, id, 't', PLANOS_PADRAO);
  assert.equal(f.ler(`clientes/${id}`).pagoAte, '2027-06-01');
});

test('bloqueio feito pelo admin: o pagamento não desfaz', async () => {
  const f = new FakeFirestore();
  const { id } = await novo(f, { status: 'bloqueado' });
  await f.doc(`clientes/${id}`).update({ assinatura: { id: 'pre1', status: 'authorized', valor: 197 } });
  rede(mpDe(id, { cobrancas: [aprovada('2026-12-13')] }));
  await conferirAssinatura(f, id, 't', PLANOS_PADRAO, new Date('2026-12-13T12:00:00Z'));
  assert.equal(f.ler(`clientes/${id}`).status, 'bloqueado');
});

test('processador: confere de hora em hora; Mercado Pago fora do ar não bloqueia; cancelada não é mais conferida', async () => {
  const K = randomBytes(32).toString('base64url');
  process.env.POSTAI_CHAVE_CRIPTO = K;
  const f = new FakeFirestore();
  usarBanco(f);
  esquecerMarcas();
  await f.doc('config/chaves').set({ mercadoPagoCifrado: cifrar('APP_USR-1', K) });
  const { id } = await novo(f, { status: 'ativo', testeAte: null, pagoAte: '2026-12-13' });
  await f.doc(`clientes/${id}`).update({ assinatura: { id: 'pre1', status: 'authorized', valor: 197 } });
  rede({ '/preapproval/': { http: 500, corpo: { message: 'fora' } } });
  assert.match(await clientes(new Date('2026-12-14T12:00:00Z')), /HTTP 500/);
  assert.equal(f.ler(`clientes/${id}`).status, 'ativo');
  rede(mpDe(id, { cobrancas: [aprovada('2026-12-13')] }));
  assert.match(await clientes(new Date('2026-12-14T13:00:00Z')), /pago até 2027-01-13/);
  const feitas = rede({ '/preapproval/': { status: 'cancelled' } });
  assert.equal(await cancelarAssinatura(f, id, 'tok', 'ze'), null);
  assert.deepEqual([feitas[0].metodo, feitas[0].corpo], ['PUT', '{"status":"cancelled"}']);
  globalThis.fetch = () => assert.fail('assinatura cancelada não deve ir à rede');
  await clientes(new Date('2027-01-25T12:00:00Z'));
  assert.deepEqual([f.ler(`clientes/${id}`).status, f.ler(`clientes/${id}`).motivoBloqueio], ['bloqueado', 'cobranca']);
});

test('cancelar: se o Mercado Pago recusar, o cadastro não muda', async () => {
  const f = new FakeFirestore();
  const { id } = await novo(f);
  await f.doc(`clientes/${id}`).update({ assinatura: { id: 'pre1', status: 'authorized', valor: 197 } });
  rede({ '/preapproval/': { http: 400, corpo: { message: 'x' } } });
  assert.match(await cancelarAssinatura(f, id, 'tok', 'ze'), /não foi cancelada/);
  assert.equal(f.ler(`clientes/${id}`).assinatura.status, 'authorized');
});

test('cadastro aberto: fechado recusa; aberto cria teste; e-mail e WhatsApp repetidos; limite do dia', async () => {
  const f = new FakeFirestore();
  const agora = new Date('2026-12-13T12:00:00Z');
  const abrir = (x = {}) => abrirTeste(f, { nome: 'Bar', email: 'l@bar.com', whatsapp: '(21) 98888-7777', ...x }, ['dono@x.com'], agora);
  assert.match((await abrir()).erro, /convite/);
  await f.doc('saas/config').set({ cadastroAberto: true });
  assert.deepEqual(await abrir(), { ok: true, email: 'l@bar.com', novo: true });
  const [c] = f.lista('clientes');
  assert.deepEqual([c.status, c.testeAte, c.whatsapp, c.limites.reels, c.tipo], ['teste', '2026-12-20', '5521988887777', 0, 'loja']);
  assert.deepEqual(await abrir(), { ok: true, email: 'l@bar.com', novo: false });
  assert.equal((await abrir({ email: 'dono@x.com' })).novo, false);
  assert.match((await abrir({ email: 'm@m.com' })).erro, /WhatsApp já tem/);
  assert.match((await abrir({ email: 'm@m.com', whatsapp: '' })).erro, /WhatsApp/);
  await f.doc('saas/cadastros').set({ dia: '2026-12-13', n: CADASTROS_DIA });
  assert.match((await abrir({ email: 'm@m.com', whatsapp: '21977776666' })).erro, /Tente amanhã/);
  assert.equal(f.lista('usuarios').length, 1);
});

test('login com Instagram: endereço, troca do código (nos dois formatos) e permissão faltando', async () => {
  const u = new URL(urlAutorizacaoInstagram('99', 'https://x/volta', 'e.m'));
  assert.deepEqual([u.host, u.searchParams.get('state'), u.searchParams.get('scope').split(',').length], ['www.instagram.com', 'e.m', 5]);
  const longo = { access_token: 'LONGO', expires_in: 5183944 };
  for (const curto of [{ data: [{ access_token: 'C', permissions: 'instagram_business_basic,instagram_business_content_publish' }] }, { access_token: 'C', permissions: ['instagram_business_content_publish'] }]) {
    const feitas = rede({ 'api.instagram.com': curto, 'graph.instagram.com/access_token': longo });
    assert.deepEqual(await trocarCodigoInstagram('cod#_', '99', 's', 'https://x/volta'), { ok: true, token: 'LONGO', expiraEmMs: 5183944000 });
    assert.equal(feitas[0].corpo.get('code'), 'cod');
  }
  rede({ 'api.instagram.com': { access_token: 'C', permissions: 'instagram_business_basic' } });
  assert.match((await trocarCodigoInstagram('c', '9', 's', 'x')).erro, /permissão de publicar/);
  rede({ 'api.instagram.com': { http: 400, corpo: { error_message: 'code already used' } } });
  assert.match((await trocarCodigoInstagram('c', '9', 's', 'x')).erro, /already used/);
});
