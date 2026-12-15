// "Comente QUERO" → mensagem no Direct, e leitura do Direct. Meta e Gemini simulados; nada sai para a rede.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { janela, lerConversas, lerMensagens } from '../lib/conversas.ts';
import { cifrar } from '../lib/cripto.ts';
import { LEITURAS_DIA, PLANOS_PADRAO } from '../lib/clientes.ts';
import { acharRegra, validarRegra } from '../lib/regrasDm.ts';
import { comDono, comMarca, usarBanco } from '../processador/firestore.ts';
import { usarChaveGemini } from '../processador/gemini.ts';
import { regrasClientes } from '../processador/laco.ts';
import { esquecerMarcas } from '../processador/marcas.ts';
import { esquecerPerfil } from '../processador/perfil.ts';
import { comentarios } from '../processador/tarefas/comentarios.ts';

const K = randomBytes(32).toString('base64url');
process.env.POSTAI_CHAVE_CRIPTO = K;
process.env.WORKER_URL = 'https://w.dev/';
usarChaveGemini(async () => 'k');
const EU = { igUserId: '1789', username: 'padaria' };
const AGORA = new Date('2026-12-13T15:00:00Z');
const regra = (x = {}) => ({ id: 'r1', palavras: ['quero'], item: null, texto: 'Oi! Me chama:', link: true, ativa: true, desde: '2026-12-13T10:00:00.000Z', ...x });

test('validarRegra: palavras, tamanho em bytes com o link e post', () => {
  const ok = validarRegra({ palavras: 'Quero, eu quero; quero', item: '57', texto: ' Oi ', link: false });
  assert.deepEqual(ok, { ok: true, regra: { palavras: ['Quero', 'eu quero', 'quero'], item: '57', texto: 'Oi', link: false } });
  for (const ruim of [{ palavras: '' }, { palavras: '!' }, { texto: '' }, { texto: 'x'.repeat(601) }, { texto: 'é'.repeat(450), link: true }, { item: '../x' }]) assert.equal(validarRegra({ palavras: 'a1', item: '', texto: 'x', link: false, ...ruim }).ok, false, JSON.stringify(ruim));
});

test('acharRegra: palavra inteira, sem acento; a do post vence; desligada e comentário antigo não', () => {
  const c = (texto, x = {}) => ({ texto, item: '57', em: '2026-12-13T12:00:00.000Z', ...x });
  assert.equal(acharRegra([regra()], c('QUERO!!! 😍'))?.id, 'r1');
  assert.equal(acharRegra([regra()], c('não quero-quero')).id, 'r1');
  assert.equal(acharRegra([regra()], c('queromais')), null);
  assert.equal(acharRegra([regra({ palavras: ['preço'] })], c('qual o PRECO?')).id, 'r1');
  assert.equal(acharRegra([regra(), regra({ id: 'doPost', item: '57' })], c('quero')).id, 'doPost');
  assert.equal(acharRegra([regra({ item: '58' })], c('quero')), null);
  assert.equal(acharRegra([regra({ ativa: false })], c('quero')), null);
  assert.equal(acharRegra([regra()], c('quero', { em: '2026-12-13T09:00:00.000Z' })), null);
});

function cenario({ regras = [regra()], lista = [], dm = () => ({ message_id: 'm1' }) } = {}) {
  const f = new FakeFirestore();
  f.docs.set('clientes/c', { nome: 'Padaria', tipo: 'loja', status: 'ativo', limites: PLANOS_PADRAO.loja });
  f.docs.set('marcas/loja', { clienteId: 'c', nome: 'Padaria' });
  f.docs.set('links/padaria', { marca: 'loja', telefone: '5521999998888' });
  f.docs.set('marcas/loja/config/perfil', { igUserId: EU.igUserId, tokenCifrado: cifrar('tok', K) });
  f.docs.set('marcas/loja/config/orcamento', { teto: 30 });
  f.docs.set('marcas/loja/config/regrasDm', { lista: regras });
  f.docs.set('marcas/loja/sistema/comentarios', { regras: regras.some((r) => r.ativa) });
  f.docs.set('marcas/loja/itens/57', { codigo: 57, status: 'PUBLICADO', igMediaId: '555', legenda: 'Comente QUERO', publicadoEm: '2026-12-13T09:00:00.000Z' });
  usarBanco(f);
  esquecerMarcas();
  const dms = [];
  let ia = 0;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('generativelanguage')) {
      ia++;
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ comentarios: lista.map((c) => ({ id: c.id, categoria: 'elogio', confianca: 0.9 })) }) }] } }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1 } });
    }
    if (u.includes('/comments?')) return Response.json({ data: lista });
    if (u.endsWith(`/${EU.igUserId}/messages`)) {
      dms.push({ corpo: JSON.parse(init.body), auth: init.headers.authorization });
      const r = dm(dms.length);
      return Response.json(r, { status: r.error ? (r.http ?? 400) : 200 });
    }
    return Response.json({ success: true });
  };
  return { f, dms, ia: () => ia };
}
const C = (id, text, em = '2026-12-13T14:00:00+0000') => ({ id, text, username: 'ana', from: { id: '9' + id, username: 'ana' }, timestamp: em });
const rodar = (agora = AGORA) => comMarca({ id: 'loja', limites: PLANOS_PADRAO.loja }, () => (esquecerPerfil(), comentarios(agora)));

test('comentário com a palavra: uma mensagem, com o link do post, sem passar pela IA', async () => {
  const { f, dms, ia } = cenario({ lista: [C('10001', 'Quero!')] });
  assert.match(await rodar(), /1 DM/);
  assert.deepEqual(dms, [{ corpo: { recipient: { comment_id: '10001' }, message: { text: 'Oi! Me chama:\nhttps://w.dev/w/padaria/57' } }, auth: 'Bearer tok' }]);
  assert.equal(ia(), 0);
  const c = f.ler('marcas/loja/comentarios/10001');
  assert.deepEqual([c.estado, c.dm.estado], ['respondido', 'enviada']);
  assert.equal(f.ler('marcas/loja/sistema/comentarios').regras, true, 'a gravação do estado não apaga a chave do painel');
  assert.equal(await rodar(new Date(AGORA.getTime() + 2 * 60_000)), 'nada a fazer');
  await rodar(new Date(AGORA.getTime() + 6 * 60_000));
  assert.equal(dms.length, 1);
});

test('duas tarefas juntas na mesma marca: uma só manda', async () => {
  const { dms } = cenario({ lista: [C('10001', 'Quero!')] });
  const r = await Promise.all([rodar(), rodar()]);
  assert.ok(r.includes('já em andamento'));
  assert.equal(dms.length, 1);
});

test('sem a palavra, segue para a classificação; regra desligada não manda nada', async () => {
  const a = cenario({ lista: [C('10002', 'Que lindo')] });
  await rodar();
  assert.deepEqual([a.dms.length, a.ia()], [0, 1]);
  const b = cenario({ regras: [regra({ ativa: false })], lista: [C('10003', 'quero')] });
  await rodar();
  assert.equal(b.dms.length, 0);
});

test('Meta fora do ar: tenta na rodada seguinte; recusa: mostra o motivo e avisa da permissão', async () => {
  const { f, dms } = cenario({ lista: [C('10001', 'quero')], dm: (n) => (n === 1 ? { http: 500, error: { message: 'x' } } : { message_id: 'm' }) });
  await rodar();
  assert.equal(f.ler('marcas/loja/comentarios/10001').dm.estado, 'enviando');
  await rodar(new Date(AGORA.getTime() + 6 * 60_000));
  assert.deepEqual([f.ler('marcas/loja/comentarios/10001').dm.estado, dms.length], ['enviada', 2]);
  const p = cenario({ lista: [C('10001', 'quero')], dm: () => ({ error: { message: 'no permission', code: 10 } }) });
  await rodar();
  const c = p.f.ler('marcas/loja/comentarios/10001');
  assert.deepEqual([c.dm.estado, c.estado], ['erro', 'precisa_voce']);
  assert.ok(p.f.lista('marcas/loja/notificacoes').some((n) => /permissão de mensagens/.test(n.titulo)));
  const v = cenario();
  v.f.docs.set('marcas/loja/comentarios/1', { ...c, em: '2026-12-01T00:00:00.000Z', dm: { ...c.dm, estado: 'enviando' } });
  await rodar();
  assert.match(v.f.ler('marcas/loja/comentarios/1').dm.erro, /7 dias/);
});

test('rodada de 5 min só nas marcas com regra; o canal dark não lê regra nenhuma', async () => {
  const { f } = cenario({ lista: [C('10001', 'quero')] });
  assert.match(await regrasClientes(), /^\[loja\].*1 DM/);
  await f.doc('marcas/loja/sistema/comentarios').set({ regras: false }, { merge: true });
  assert.equal(await regrasClientes(), 'nenhuma regra ligada');
  f.docs.set('config/perfil', { igUserId: '1', tokenCifrado: cifrar('t', K) });
  f.docs.set('config/regrasDm', { lista: [regra()] });
  f.docs.set('itens/57', { codigo: 57, status: 'PUBLICADO', igMediaId: '555', legenda: '', publicadoEm: '2026-12-13T09:00:00.000Z' });
  await comDono(() => (esquecerPerfil(), comentarios(AGORA)));
  assert.equal(f.ler('comentarios/10001').dm, undefined);
});

test('cota: regra ligada em uma marca parada custa o que o /admin estima', async () => {
  const { f } = cenario();
  await regrasClientes();
  const antes = f.docsLidos;
  esquecerMarcas();
  await regrasClientes();
  const naoVenceu = f.docsLidos - antes;
  await f.doc('marcas/loja/sistema/comentarios').set({ lidoEm: '2026-01-01T00:00:00.000Z' }, { merge: true });
  const meio = f.docsLidos;
  await regrasClientes();
  const porDia = (f.docsLidos - meio) * 288;
  console.log(`regra ligada: ${porDia} leituras por dia (rodada sem vencer: ${naoVenceu})`);
  assert.equal(porDia, LEITURAS_DIA.porRegraDm);
});

test('Direct: quem é a outra pessoa, ordem, minhas mensagens e a janela de 24 horas', () => {
  assert.deepEqual(lerConversas({ data: [{ id: 'c1', updated_time: 1765638000, participants: { data: [{ username: 'padaria', id: 'x' }, { username: 'ana', id: '5' }] } }, { id: 'c2', updated_time: '2026-12-13T14:00:00+0000' }] }, EU), [
    { id: 'c1', com: 'ana', atualizada: new Date(1765638000_000).toISOString() },
    { id: 'c2', com: 'conta do Instagram', atualizada: '2026-12-13T14:00:00.000Z' },
  ]);
  const ms = lerMensagens({ messages: { data: [{ id: '2', created_time: '2026-12-13T14:00:00+0000', from: { username: 'padaria', id: '1789' }, message: 'Oi' }, { id: '1', created_time: '2026-12-13T13:00:00+0000', from: { username: 'ana', id: '95' }, message: 'Tem bolo?' }] } }, EU);
  assert.deepEqual(ms.map((m) => [m.id, m.minha]), [['1', false], ['2', true]]);
  assert.deepEqual(janela(ms, AGORA.getTime()), { para: '95', ate: '2026-12-14T13:00:00.000Z' });
  assert.equal(janela(ms, Date.parse('2026-12-14T13:00:01Z')), null);
  assert.deepEqual([lerConversas({}, EU), lerMensagens({}, EU), janela([])], [[], [], null]);
});
