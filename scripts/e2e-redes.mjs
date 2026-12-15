/**
 * Meta e Mercado Pago falsos para scripts/e2e.mjs, carregados só no `next dev` do teste (NODE_OPTIONS=--import). O
 * estado fica num arquivo, para o teste mudar a situação do pagamento e ver o que foi pedido.
 */
import { appendFileSync, readFileSync } from 'node:fs';

const real = globalThis.fetch;
const PASTA = process.env.E2E_REDES;
const ler = () => JSON.parse(readFileSync(`${PASTA}/redes.json`, 'utf8'));
const hoje = () => new Date().toISOString();

globalThis.fetch = async (alvo, init) => {
  const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url);
  if (!/(instagram|facebook|mercadopago)\.com$/.test(url.hostname)) return real(alvo, init);
  const { hostname, pathname: p } = url;
  const metodo = init?.method ?? 'GET';
  const e = ler();
  appendFileSync(`${PASTA}/redes.log`, JSON.stringify({ metodo, host: hostname, p, corpo: typeof init?.body === 'string' ? JSON.parse(init.body) : null }) + '\n');
  if (hostname === 'api.mercadopago.com') {
    if (p === '/users/me') return Response.json({ id: 1, nickname: 'POSTAI' });
    if (p === '/preapproval') return Response.json({ id: 'pre1', init_point: 'https://www.mercadopago.com.br/subscriptions/checkout?preapproval_id=pre1' }, { status: 201 });
    if (p.startsWith('/authorized_payments')) return Response.json({ paging: { total: 1 }, results: e.pago ? [{ debit_date: hoje(), payment: { status: 'approved' } }] : [] });
    return Response.json({ id: 'pre1', status: e.pago ? 'authorized' : 'pending', external_reference: e.cliente });
  }
  if (hostname === 'api.instagram.com') return Response.json({ data: [{ access_token: 'CURTO', user_id: '1', permissions: 'instagram_business_content_publish' }] });
  if (hostname === 'graph.instagram.com') {
    if (p === '/access_token') return Response.json({ access_token: 'LONGO', expires_in: 5183944 });
    if (p.endsWith('/me')) return Response.json({ user_id: '178900', username: 'padariadoze' });
    if (p.endsWith('/conversations')) return Response.json({ data: [{ id: 'conv1', updated_time: hoje(), participants: { data: [{ username: 'padariadoze', id: '178900' }, { username: 'ana.cliente', id: '55501' }] } }] });
    if (p.endsWith('/conv1')) return Response.json({ messages: { data: [{ id: 'm1', created_time: hoje(), from: { username: 'ana.cliente', id: '55501' }, message: 'Tem bolo de cenoura?' }] } });
    return Response.json({ message_id: 'm2' });
  }
  if (p.endsWith('/adaccounts')) return Response.json({ data: [{ account_id: '10', name: 'Conta da Padaria', currency: 'BRL', account_status: 1 }] });
  if (p.endsWith('/me/accounts')) return Response.json({ data: [{ id: '20', name: 'Página da Padaria', instagram_business_account: { id: '178900' } }] });
  if (p.endsWith('/search')) return Response.json({ data: [{ key: '269969', name: 'Niterói', region: 'Rio de Janeiro', country_code: 'BR' }] });
  if (metodo === 'POST') return Response.json({ id: { campaigns: '90001', adsets: '90002', adcreatives: '90003', ads: '90004' }[p.split('/').at(-1)] ?? 'ok' });
  return Response.json({ 90001: { effective_status: 'ACTIVE', insights: { data: [{ spend: '12.50', reach: '900', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '4' }] }] } } });
};
