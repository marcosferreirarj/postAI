// Fase 4 da v2: modo férias. Regras puras (vagas, previsão por mês na virada, validação), despacho no período,
// fim com resumo único e o modo B (aprova na vaga ou descarta), sobre o Firestore em memória.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { distribuirVagas, estimativaFila, feriasTerminaram, horariosDeFerias, mesesQueNaoCabem, previsaoPorMes, validarFerias, vagasDaLista } from '../lib/ferias.ts';
import { decidirRubrica } from '../lib/pipeline.ts';
import { ESTIMATIVA_POR_FORMATO, competencia } from '../lib/orcamento.ts';
import { usarBanco } from '../processador/firestore.ts';
import { despacho } from '../processador/tarefas/despacho.ts';
import { concluirFerias } from '../processador/tarefas/pipeline.ts';

const H = { post: ['12:00'], video: ['18:00'] };

test('validarFerias', () => {
  const ok = { inicio: '2026-12-20', fim: '2026-12-31', posts: 6, videos: 2, modo: 'A', notaMinima: 8 };
  assert.deepEqual(validarFerias(ok, '2026-12-11'), []);
  assert.match(validarFerias({ ...ok, fim: '2026-12-19' }, '2026-12-11').join(), /fim vem antes/);
  assert.match(validarFerias({ ...ok, inicio: '2026-12-01' }, '2026-12-11').join(), /passado/);
  assert.match(validarFerias({ ...ok, posts: 0, videos: 0 }, '2026-12-11').join(), /Entre 1 e 120/);
  assert.match(validarFerias({ ...ok, notaMinima: 6 }, '2026-12-11').join(), /7 a 10/);
});

test('vagas distribuídas por igual e previsão separada por mês na virada', () => {
  const v = distribuirVagas('2026-12-30', '2027-01-02', { post: 4, video: 1 }, H);
  assert.equal(v.length, 5);
  assert.deepEqual(v.filter((x) => x.fila === 'post').map((x) => x.quando), ['2026-12-30T15:00:00.000Z', '2026-12-31T15:00:00.000Z', '2027-01-01T15:00:00.000Z', '2027-01-02T15:00:00.000Z']);
  assert.equal(new Set(v.map((x) => x.chave)).size, 5);
  const p = previsaoPorMes(v, { post: 1, video: 3 });
  assert.deepEqual(p, { '2026-12': 2 + 3, '2027-01': 2 });
  // Dezembro já tem 53 comprometidos: 53 + 5 passa de 95% de 59,80 (56,81); janeiro cabe.
  assert.deepEqual(mesesQueNaoCabem(p, { '2026-12': 53 }, 59.8), ['2026-12']);
  assert.deepEqual(mesesQueNaoCabem(p, {}, 59.8), []);
});

test('horários: melhores do público, senão das agendas, senão padrão; estimativa conservadora por fila', () => {
  const grade = Array.from({ length: 7 }, () => [0, 1, 5, 2, 9, 3]); // 18h e 12h lideram
  assert.deepEqual(horariosDeFerias([], grade), { post: ['18:00', '12:00'], video: ['18:00', '12:00'] });
  assert.deepEqual(horariosDeFerias([{ fila: 'post', horarios: ['09:00', '19:00'], ativo: true }], null), { post: ['09:00', '19:00'], video: ['18:00'] });
  const temas = [{ fila: 'post', formatoPadrao: 'imagem', ativo: true }, { fila: 'post', formatoPadrao: 'carrossel', ativo: true }];
  assert.equal(estimativaFila(temas, 'post', false), Math.max(ESTIMATIVA_POR_FORMATO.imagem, ESTIMATIVA_POR_FORMATO.carrossel));
  assert.ok(estimativaFila(temas, 'post', true) > estimativaFila(temas, 'post', false));
});

test('fim das férias e vagas da lista na janela; rubrica sobe a régua', () => {
  assert.equal(feriasTerminaram({ ativo: true, encerrarEm: null, fim: '2026-12-13' }, new Date('2026-12-14T15:00:00Z')), true);
  assert.equal(feriasTerminaram({ ativo: true, encerrarEm: null, fim: '2026-12-14' }, new Date('2026-12-14T15:00:00Z')), false);
  assert.equal(feriasTerminaram({ ativo: true, encerrarEm: '2026-12-14T10:00:00Z', fim: '2026-12-31' }, new Date('2026-12-14T15:00:00Z')), true);
  const lista = [{ fila: 'post', quando: '2026-12-14T21:00:00.000Z', chave: 'x' }];
  assert.equal(vagasDaLista(lista, new Date('2026-12-14T21:00:00Z'), 6).length, 1);
  assert.equal(vagasDaLista(lista, new Date('2026-12-14T20:00:00Z'), 6).length, 0);
  assert.equal(decidirRubrica(7.5, 0), 'seguir');
  assert.equal(decidirRubrica(7.5, 0, 8.5), 'reescrever');
  assert.equal(decidirRubrica(7.5, 2, 8.5), 'seguir'); // sem reescrita sobrando: o modo B descarta
});

// ---------- Firestore ----------

const AGORA = new Date('2026-12-14T15:00:00Z'); // seg 12:00 SP: a agenda geraria a vaga das 18:00
const FERIAS = { id: 'f1', ativo: true, inicio: '2026-12-14', fim: '2026-12-20', posts: 1, videos: 0, modo: 'B', notaMinima: 8, vagas: [{ fila: 'post', quando: '2026-12-14T21:00:00.000Z', chave: 'ferias_post_2026-12-14_1800_0' }], previsao: { porMes: {} }, criadoEm: '2026-12-10T00:00:00Z', encerrarEm: null, encerradoEm: null };
function banco(docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('config/autonomia', AUTONOMIA_PADRAO);
  db.docs.set('agendas/a', { fila: 'post', dias: [1], horarios: ['18:00'], ativo: true });
  db.docs.set('temas/t', { tema: 'Café', fila: 'post', formatoPadrao: 'imagem', prioridade: 3, ativo: true });
  db.docs.set(`custosMes/${competencia(AGORA)}`, { real: 0, reservado: 0 });
  db.docs.set('experimentos/e1', { id: 'e1', variavel: 'gancho', fila: 'post', A: 'a', B: 'b', estado: 'rodando', contagem: { A: 0, B: 0 } });
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  return db;
}

test('despacho nas férias B: agenda parada, vaga das férias vira item (fora do experimento)', async () => {
  const db = banco({ 'config/ferias': FERIAS });
  await despacho(AGORA);
  const itens = db.lista('itens');
  assert.equal(itens.length, 1);
  assert.deepEqual([itens[0].ferias, itens[0].feriasQuando, itens[0].experimento], ['f1', '2026-12-14T21:00:00.000Z', undefined]);
  assert.equal(db.ler('despachos/a_2026-12-14_18:00'), undefined, 'a agenda não gerou');
});

test('fim das férias: agendas voltam na mesma rodada e o resumo sai uma vez só', async () => {
  const db = banco({ 'config/ferias': { ...FERIAS, encerrarEm: '2026-12-14T14:00:00Z' } });
  const r = await despacho(AGORA);
  assert.match(r, /férias encerradas/);
  assert.equal(db.ler('config/ferias').ativo, false);
  assert.equal(db.lista('itens').length, 1, 'a agenda gerou a vaga das 18:00');
  assert.equal(db.lista('itens')[0].ferias, undefined);
  await despacho(new Date(AGORA.getTime() + 5 * 60_000));
  assert.equal(db.lista('notificacoes').filter((n) => n.titulo === 'Fim das férias').length, 1);
});

test('modo B: nota baixa descarta com aviso; nota boa aprova para a hora da vaga', async () => {
  const pend = (codigo, nota) => ({ codigo, fila: 'post', formato: 'imagem', status: 'PENDENTE_APROVACAO', nota, reescritas: 2, legenda: 'L', roteiro: 'R', comentarioRefazer: '', destinos: ['instagram'], arquivos: [{ chave: 'a.jpg', mime: 'image/jpeg', tipo: 'imagem' }], reservaRestante: 0, ferias: 'f1', feriasQuando: '2099-01-01T21:00:00.000Z', atualizadoEm: '2026-12-14T00:00:00Z' });
  const db = banco({ 'config/ferias': FERIAS, 'itens/1': pend(1, 7.2), 'itens/2': pend(2, 8.6) });
  assert.equal(await concluirFerias({ ...db.ler('itens/1'), id: '1' }), true);
  assert.equal(db.ler('itens/1').status, 'DESCARTADO');
  assert.deepEqual(db.lista('acoesAuto').map((a) => a.tipo), ['feriasDescarte']);
  assert.ok(db.lista('notificacoes').some((n) => n.titulo.includes('descartado')));
  assert.equal(await concluirFerias({ ...db.ler('itens/2'), id: '2' }), true);
  assert.deepEqual([db.ler('itens/2').status, db.ler('itens/2').agendadoPara], ['AGENDADO', '2099-01-01T21:00:00.000Z']);
  // Item que não é das férias segue o fluxo normal.
  assert.equal(await concluirFerias({ ...pend(3, 9), ferias: null, id: '3' }), false);
});
