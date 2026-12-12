// Fase 4 da v2: modo econômico (Flex + lote noturno das imagens). Regras puras, cobrança com desconto e a tarefa
// `lote` sobre o Firestore em memória, com a Batch API simulada no `fetch`. Nenhuma chamada externa.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { economico, esperaLote, estadoDoLote, parado, prazoLote, respostasDoLote } from '../lib/lote.ts';
import { competencia } from '../lib/orcamento.ts';
import { registrarCusto } from '../processador/custos.ts';
import { usarBanco } from '../processador/firestore.ts';
import { usarChaveGemini } from '../processador/gemini.ts';
import { esquecerPerfil } from '../processador/perfil.ts';
import { lote } from '../processador/tarefas/lote.ts';
import { gravar, pipeline } from '../processador/tarefas/pipeline.ts';

usarChaveGemini(async () => 'chave-teste');
gravar.imagem = async (item) => ({ chave: `imagens/${item.id}/capa.jpg`, mime: 'image/jpeg', tipo: 'imagem' });
gravar.foto = async (item, n) => `imagens/${item.id}/foto-${n + 1}.jpg`;

const LIGADO = { ...AUTONOMIA_PADRAO, lote: { ligado: true, hora: '02:00', margemH: 3 } };
const MADRUGADA = new Date('2026-12-14T05:30:00Z'); // seg 02:30 em SP
const MES = `custosMes/${competencia(new Date())}`;
const IMG = { modelo: 'gemini-nano-banana-2.1', etapa: 'imagem_2k', entradaPorMilhao: 0, saidaPorMilhao: 0, porUnidade: 0.3, validoDe: '2026-01-01', validoAte: null };
const futuro = (h) => new Date(MADRUGADA.getTime() + h * 3_600_000).toISOString();

// ---------- puro ----------

test('economico: só itens da agenda, sem refação nem renarração, com o modo ligado', () => {
  assert.equal(economico({ origem: 'agenda' }, LIGADO), true);
  assert.equal(economico({ origem: 'manual' }, LIGADO), false); // "Gerar agora"
  assert.equal(economico({ origem: 'agenda', comentarioRefazer: 'mais curto' }, LIGADO), false);
  assert.equal(economico({ origem: 'agenda', renarrar: true }, LIGADO), false);
  assert.equal(economico({ origem: 'agenda' }, AUTONOMIA_PADRAO), false);
  assert.equal(esperaLote({ origem: 'agenda', lotePrazo: futuro(2) }, LIGADO, MADRUGADA), true);
  assert.equal(esperaLote({ origem: 'agenda', lotePrazo: futuro(-1) }, LIGADO, MADRUGADA), false);
  assert.equal(esperaLote({ origem: 'agenda', lotePrazo: futuro(2), loteEstado: 'cancelado' }, LIGADO, MADRUGADA), false);
  assert.equal(esperaLote({ origem: 'agenda', lotePrazo: null }, LIGADO, MADRUGADA), false);
  assert.equal(prazoLote('2026-12-14T21:00:00.000Z', 3), '2026-12-14T12:00:00.000Z');
  assert.deepEqual([parado({ loteEstado: 'esperando' }), parado({ loteEstado: 'enviado' }), parado({ loteEstado: 'pronto' }), parado({})], [true, true, false, false]);
});

test('estado e respostas do lote aceitam JOB_STATE_* e BATCH_STATE_* e os dois formatos de saída', () => {
  assert.equal(estadoDoLote({ metadata: { state: 'BATCH_STATE_SUCCEEDED' } }), 'pronto');
  assert.equal(estadoDoLote({ state: 'JOB_STATE_SUCCEEDED' }), 'pronto');
  assert.equal(estadoDoLote({ metadata: { state: 'JOB_STATE_EXPIRED' } }), 'falhou');
  assert.equal(estadoDoLote({ metadata: { state: 'BATCH_STATE_RUNNING' } }), 'rodando');
  const a = respostasDoLote({ response: { inlinedResponses: { inlinedResponses: [{ metadata: { key: 'item-1' }, response: { ok: 1 } }] } } });
  assert.deepEqual(a.get('item-1'), { resposta: { ok: 1 }, erro: null });
  const b = respostasDoLote({ metadata: { output: { inlinedResponses: [{ metadata: { key: 'item-2' }, error: { message: 'bloqueado' } }] } } });
  assert.deepEqual(b.get('item-2'), { resposta: null, erro: 'bloqueado' });
});

// ---------- Firestore ----------

function banco(docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('catalogoModelos/img', IMG);
  db.docs.set('catalogoModelos/foto', { ...IMG, etapa: 'imagem_1k', porUnidade: 0.2 });
  db.docs.set('config/autonomia', LIGADO);
  db.docs.set('config/perfil', {});
  db.docs.set(MES, { real: 0, reservado: 0 });
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  esquecerPerfil();
  return db;
}

const esperando = (id, o = {}) => ({ codigo: Number(id), fila: 'post', formato: 'imagem', status: 'GERANDO', etapa: 'imagem', origem: 'agenda', legenda: 'L', roteiro: 'R', promptImagem: 'P', arquivos: [], reservaRestante: 0.3, tentativas: 0, atualizadoEm: '2026-12-14T00:00:00Z', lotePrazo: futuro(6), loteEstado: 'esperando', ...o });

/** Batch API falsa. `estado` do GET; `imagens` = ids que voltam com imagem. */
function simular({ estado = 'BATCH_STATE_SUCCEEDED', imagens = [], lista = [] } = {}) {
  const chamadas = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    chamadas.push(`${init.method ?? 'GET'} ${u}`);
    if (init.body) chamadas.corpo = JSON.parse(init.body);
    const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } });
    if (u.endsWith(':batchGenerateContent')) return json({ name: 'batches/abc' });
    if (u.includes('/batches?')) return json({ operations: lista });
    if (u.includes('/batches/')) {
      const inlined = imagens.map((id) => ({ metadata: { key: `item-${id}` }, response: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: Buffer.from('png').toString('base64') } }] } }] } }));
      return json({ name: 'batches/abc', metadata: { state: estado }, response: { inlinedResponses: { inlinedResponses: inlined } } });
    }
    throw new Error(`fetch inesperado: ${u}`);
  };
  return chamadas;
}

test('registrarCusto econômico: paga a metade, grava a etapa com sufixo e soma a economia', async () => {
  const db = banco({ 'itens/5': esperando('5') });
  const custo = await registrarCusto('5', 'imagem_2k', 'gemini-nano-banana-2.1', { unidades: 1 }, { economico: 'lote' });
  assert.ok(Math.abs(custo - 0.15) < 1e-9);
  assert.ok(Math.abs(db.ler(MES).economiaLote - 0.15) < 1e-9);
  assert.ok(Math.abs(db.ler(MES).real - 0.15) < 1e-9);
  assert.deepEqual(Object.keys(db.ler('itens/5').custoPorEtapa), ['imagem_2k_lote']);
  // Modo normal não mexe na economia.
  await registrarCusto('5', 'imagem_2k', 'gemini-nano-banana-2.1', { unidades: 1 });
  assert.ok(Math.abs(db.ler(MES).economiaLote - 0.15) < 1e-9);
});

test('pipeline: item esperando o lote não trava a fila nem é reiniciado', async () => {
  const db = banco({ 'itens/5': esperando('5') });
  assert.match(await pipeline(), /nada a fazer/);
  assert.equal(db.ler('itens/5').atualizadoEm, '2026-12-14T00:00:00Z');
});

test('lote: pré-despacho na hora, job com os itens esperando, e a imagem volta com preço de lote', async () => {
  const db = banco({ 'itens/5': esperando('5'), 'agendas/a': { fila: 'post', dias: [1], horarios: ['18:00'], ativo: true }, 'temas/t': { tema: 'Café', fila: 'post', formatoPadrao: 'imagem', prioridade: 3, ativo: true }, 'sistema/contadores': { item: 5 } });
  const chamadas = simular({ imagens: ['5'] });
  const r = await lote(MADRUGADA);
  assert.match(r, /pré-despacho: 1 vaga/);
  const novo = db.ler('itens/6');
  assert.equal(novo.status, 'RASCUNHO');
  assert.equal(novo.lotePrazo, '2026-12-14T12:00:00.000Z'); // 18:00 SP − 6 h − 3 h
  assert.match(r, /1 imagem\(ns\) no lote/);
  assert.deepEqual([db.ler('itens/5').loteEstado, db.ler('itens/5').loteJob], ['enviado', 'lote_20261214053000']);
  assert.equal(db.ler('lotes/lote_20261214053000').estado, 'rodando');
  assert.equal(chamadas.filter((c) => c.includes(':batchGenerateContent')).length, 1);

  // Mesmo dia: não pré-despacha de novo; o job voltou: imagem gravada, item segue no pipeline.
  const r2 = await lote(new Date(MADRUGADA.getTime() + 10 * 60_000));
  assert.doesNotMatch(r2, /pré-despacho/);
  const item = db.ler('itens/5');
  assert.deepEqual([item.loteEstado, item.arquivos[0].chave], ['pronto', 'imagens/5/capa.jpg']);
  assert.equal(db.ler('lotes/lote_20261214053000').estado, 'pronto');
  assert.ok(Math.abs(db.ler(MES).economiaLote - 0.15) < 1e-9);
  assert.equal(chamadas.filter((c) => c.includes(':batchGenerateContent')).length, 1, 'o item não entra em outro job');
});

test('lote: prazo vencido cai no modo normal e o resultado tardio é ignorado', async () => {
  const db = banco({
    'itens/5': esperando('5', { loteEstado: 'enviado', loteJob: 'lote_x', lotePrazo: futuro(-1) }),
    'lotes/lote_x': { estado: 'rodando', job: 'batches/abc', itens: ['5'], criadoEm: futuro(-5) },
  });
  simular({ imagens: ['5'] });
  const r = await lote(MADRUGADA);
  assert.match(r, /1 item\(ns\) no modo normal/);
  const item = db.ler('itens/5');
  assert.deepEqual([item.loteEstado, item.arquivos.length], ['cancelado', 0]);
  assert.deepEqual(db.lista('acoesAuto').map((a) => a.tipo), ['loteFallback']);
  assert.equal(db.ler(MES).real, 0, 'não cobra o resultado tardio');
});

test('lote: depois de uma queda ao criar, acha o job pelo nome; job que falhou devolve ao modo normal', async () => {
  let db = banco({ 'itens/5': esperando('5', { loteEstado: 'enviado', loteJob: 'lote_y' }), 'lotes/lote_y': { estado: 'criando', job: null, itens: ['5'], criadoEm: futuro(-1) }, 'sistema/lote': { preDia: '2026-12-14' } });
  const chamadas = simular({ estado: 'BATCH_STATE_RUNNING', lista: [{ name: 'batches/abc', metadata: { displayName: 'lote_y' } }] });
  await lote(MADRUGADA);
  assert.deepEqual([db.ler('lotes/lote_y').estado, db.ler('lotes/lote_y').job], ['rodando', 'batches/abc']);
  assert.equal(chamadas.filter((c) => c.includes(':batchGenerateContent')).length, 0, 'não cria outro job');

  db = banco({ 'itens/5': esperando('5', { loteEstado: 'enviado', loteJob: 'lote_z' }), 'lotes/lote_z': { estado: 'rodando', job: 'batches/abc', itens: ['5'], criadoEm: futuro(-1) }, 'sistema/lote': { preDia: '2026-12-14' } });
  simular({ estado: 'JOB_STATE_FAILED' });
  assert.match(await lote(MADRUGADA), /lote_z: falhou/);
  assert.equal(db.ler('itens/5').loteEstado, 'cancelado');
  assert.equal(db.ler('lotes/lote_z').estado, 'falhou');
});

test('lote: modo desligado devolve ao modo normal quem ainda não entrou em job', async () => {
  const db = banco({ 'itens/5': esperando('5'), 'config/autonomia': AUTONOMIA_PADRAO });
  simular();
  await lote(MADRUGADA);
  assert.equal(db.ler('itens/5').loteEstado, 'cancelado');
});

const LAMINAS = ['Um', 'Dois', 'Três', 'Quatro'].map((titulo) => ({ titulo, destaque: '', apoio: 'a', foto: `scene ${titulo}` }));
const carrossel = (o = {}) => esperando('5', { formato: 'carrossel', laminas: LAMINAS, printsTopicos: ['', 'pdv', '', ''], fotos: [], ...o });

test('lote: carrossel manda a capa em 2K e as fotos em 1K; a foto que não volta fica para o modo normal', async () => {
  const db = banco({ 'itens/5': carrossel(), 'sistema/lote': { preDia: '2026-12-14' } });
  const chamadas = simular({ imagens: ['5', '5-f0', '5-f3'] });
  assert.match(await lote(MADRUGADA), /4 imagem\(ns\) no lote/);
  const pedidos = chamadas.corpo.batch.input_config.requests.requests;
  assert.deepEqual(pedidos.map((p) => [p.metadata.key, p.request.generationConfig.imageConfig.imageSize]), [['item-5', '2K'], ['item-5-f0', '1K'], ['item-5-f2', '1K'], ['item-5-f3', '1K']]);
  await lote(new Date(MADRUGADA.getTime() + 10 * 60_000));
  const i = db.ler('itens/5');
  assert.equal(i.loteEstado, 'pronto');
  assert.deepEqual(i.fotos, ['imagens/5/foto-1.jpg', '', '', 'imagens/5/foto-4.jpg']);
  assert.ok(Math.abs(db.ler(MES).real - (0.15 + 2 * 0.1)) < 1e-9);
});

test('lote: capa que não volta cai no modo normal sem perder as fotos pagas', async () => {
  const db = banco({ 'itens/5': carrossel(), 'sistema/lote': { preDia: '2026-12-14' } });
  simular({ imagens: ['5-f0', '5-f2', '5-f3'] });
  await lote(MADRUGADA);
  await lote(new Date(MADRUGADA.getTime() + 10 * 60_000));
  const i = db.ler('itens/5');
  assert.equal(i.loteEstado, 'cancelado');
  assert.equal(i.fotos.filter(Boolean).length, 3);
  assert.match(db.lista('acoesAuto')[0].detalhe, /R\$ 0,15 a mais/, 'só a capa falta');
});
