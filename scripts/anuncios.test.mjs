// Anúncios: limites da verba, corpo de cada etapa, tudo pausado, desfazer no meio e ligar por último a campanha. Meta simulada.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { buscarCidades, contasDoToken, corpos, criarNaMeta, ligarNaMeta, numerosDaMeta, totalComImposto, validarPedido } from '../lib/anuncios.ts';

const original = globalThis.fetch;
afterEach(() => void (globalThis.fetch = original));
const pedido = (x = {}) => ({ objetivo: 'whatsapp', mediaId: '17900001', nome: 'postAI #57', verba: 100, dias: 7, cidade: { chave: '269969', nome: 'Niterói, Rio de Janeiro' }, raioKm: 20, ...x });
const cfg = { conta: { id: '10', nome: 'C', moeda: 'BRL' }, pagina: { id: '20', nome: 'P', igId: '30' } };
/** `falha`: trecho da URL que a Meta recusa. */
const meta = (falha) => {
  const feitas = [];
  let n = 100;
  globalThis.fetch = async (url, init = {}) => {
    const caminho = new URL(url).pathname.replace('/v27.0', '');
    feitas.push({ m: init.method, caminho, corpo: init.body && JSON.parse(init.body) });
    assert.ok(!String(url).includes('TOK'), 'o token não vai na URL');
    if (falha && caminho.includes(falha) && init.method === 'POST') return Response.json({ error: { message: 'x', error_user_msg: 'Página sem WhatsApp', code: 100 } }, { status: 400 });
    return Response.json(init.method === 'DELETE' ? { success: true } : { id: String(++n) });
  };
  return feitas;
};

test('total com imposto e limites do pedido', () => {
  assert.equal(totalComImposto(100), 112.15);
  assert.equal(validarPedido(pedido()), null);
  for (const ruim of [{ verba: 41 }, { verba: 5001 }, { verba: NaN }, { dias: 0 }, { dias: 31 }, { dias: 1.5 }, { raioKm: 10 }, { raioKm: 81 }, { cidade: { chave: '', nome: '' } }, { mediaId: '' }, { objetivo: 'vendas' }]) assert.equal(typeof validarPedido(pedido(ruim)), 'string', JSON.stringify(ruim));
});

test('corpos: verba em centavos como total, data de fim, só Instagram e só a cidade; WhatsApp usa a Página', () => {
  const c = corpos(pedido(), cfg, Date.parse('2026-12-13T12:00:00Z'));
  assert.deepEqual([c.conjunto.lifetime_budget, c.conjunto.end_time, c.conjunto.destination_type, c.conjunto.optimization_goal], [10_000, '2026-12-20T12:00:00.000Z', 'WHATSAPP', 'CONVERSATIONS']);
  assert.deepEqual(c.conjunto.promoted_object, { page_id: '20' });
  assert.deepEqual(c.conjunto.targeting.geo_locations, { cities: [{ key: '269969', radius: 20, distance_unit: 'kilometer' }] });
  assert.equal(c.conjunto.targeting.targeting_automation.advantage_audience, 0);
  assert.equal(c.criativo.source_instagram_media_id, '17900001');
  const e = corpos(pedido({ objetivo: 'engajamento' }), cfg);
  assert.deepEqual([e.conjunto.destination_type, e.conjunto.promoted_object, e.criativo.call_to_action], ['ON_POST', undefined, undefined]);
});

test('criar: quatro passos, todos pausados', async () => {
  const f = meta();
  assert.deepEqual(await criarNaMeta('TOK', cfg, pedido()), { ok: true, campanhaId: '101', conjuntoId: '102', anuncioId: '104' });
  assert.deepEqual(f.map((x) => x.caminho), ['/act_10/campaigns', '/act_10/adsets', '/act_10/adcreatives', '/act_10/ads']);
  assert.deepEqual(f.filter((x) => 'status' in x.corpo).map((x) => x.corpo.status), ['PAUSED', 'PAUSED', 'PAUSED']);
  assert.equal(f[1].corpo.campaign_id, '101');
});

test('criar: falhou no meio, apaga a campanha e mostra o motivo da Meta', async () => {
  const f = meta('adsets');
  assert.match((await criarNaMeta('TOK', cfg, pedido())).erro, /Página sem WhatsApp/);
  assert.deepEqual(f.at(-1), { m: 'DELETE', caminho: '/101', corpo: undefined });
  const g = meta('campaigns');
  assert.equal((await criarNaMeta('TOK', cfg, pedido())).ok, false);
  assert.equal(g.length, 1);
});

test('ligar: campanha por último; prazo conta da primeira vez; falha antes dela não gasta', async () => {
  const a = { campanhaId: '1', conjuntoId: '2', anuncioId: '3', dias: 7, fim: null };
  const agora = Date.parse('2026-12-13T12:00:00Z');
  const f = meta();
  assert.deepEqual(await ligarNaMeta('TOK', a, agora), { ok: true, fim: '2026-12-20T12:00:00.000Z' });
  assert.deepEqual(f.map((x) => x.caminho), ['/2', '/3', '/1']);
  assert.equal(f[0].corpo.end_time, '2026-12-20T12:00:00.000Z');
  const g = meta();
  await ligarNaMeta('TOK', { ...a, fim: '2026-12-15T00:00:00.000Z' }, agora);
  assert.equal('end_time' in g[0].corpo, false);
  const h = meta('/3');
  assert.equal((await ligarNaMeta('TOK', a, agora)).ok, false);
  assert.ok(!h.some((x) => x.caminho === '/1'));
});

test('contas, cidades e números: só o que serve', async () => {
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    if (u.pathname.endsWith('/adaccounts')) return Response.json({ data: [{ account_id: '10', name: 'C', currency: 'BRL', account_status: 1 }, { account_id: '11', account_status: 2 }] });
    if (u.pathname.endsWith('/accounts')) return Response.json({ data: [{ id: '20', name: 'P', instagram_business_account: { id: '30' } }, { id: '21', name: 'sem IG' }] });
    if (u.pathname.endsWith('/search')) return Response.json({ data: [{ key: '1', name: 'Niterói', region: 'Rio de Janeiro', country_code: 'BR' }, { key: '2', name: 'X', country_code: 'US' }] });
    return Response.json({ 1: { effective_status: 'ACTIVE', insights: { data: [{ spend: '12.5', reach: '900', actions: [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: '4' }] }] } }, 2: { effective_status: 'PAUSED' } });
  };
  assert.deepEqual(await contasDoToken('t'), { ok: true, contas: [cfg.conta], paginas: [cfg.pagina] });
  assert.deepEqual(await buscarCidades('t', 'nit'), { ok: true, cidades: [{ chave: '1', nome: 'Niterói, Rio de Janeiro' }] });
  const n = await numerosDaMeta('t', ['1', '2']);
  assert.deepEqual(n.porCampanha['1'], { situacao: 'ACTIVE', gasto: 12.5, alcance: 900, conversas: 4, engajamentos: 0 });
  assert.equal(n.porCampanha['2'].gasto, 0);
});
