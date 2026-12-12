// Fase 4 da v2: experimentos A/B. Teste de permutação com dados fixos, regras puras, despacho alternando A e B e o
// fechamento pela tarefa de insights, sobre o Firestore em memória. Nenhuma chamada externa.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { testePermutacao } from '../lib/estatistica.ts';
import { calcularResultado, escolherVariante, limitarHashtags, terminou, validarExperimento, varianteDoItem } from '../lib/experimentos.ts';
import { AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { competencia } from '../lib/orcamento.ts';
import { fecharExperimento } from '../processador/experimentos.ts';
import { usarBanco } from '../processador/firestore.ts';
import { despacho } from '../processador/tarefas/despacho.ts';

test('teste de permutação: A = B dá p = 1; diferença grande dá p pequeno (exato e por sorteio, repetível)', () => {
  assert.equal(testePermutacao([5, 5, 5], [5, 5, 5]).p, 1);
  const exato = testePermutacao([10, 11, 12, 10, 11, 12], [1, 2, 1, 2, 1, 2]);
  assert.equal(exato.exato, true);
  assert.ok(Math.abs(exato.p - 2 / 924) < 1e-12, String(exato.p)); // só as duas divisões extremas
  const a = Array.from({ length: 10 }, (_, i) => 20 + (i % 3));
  const b = Array.from({ length: 10 }, (_, i) => 5 + (i % 3));
  const s1 = testePermutacao(a, b);
  assert.equal(s1.exato, false);
  assert.ok(s1.p < 0.001);
  assert.equal(testePermutacao(a, b).p, s1.p, 'mesma semente, mesmo p');
  assert.ok(testePermutacao([3, 5, 4, 6, 5, 4, 3], [4, 5, 3, 6, 4, 5, 4]).p > 0.5);
});

test('escolherVariante mantém A e B com no máximo 1 de diferença', () => {
  const c = { A: 0, B: 0 };
  let s = 0.3;
  for (let i = 0; i < 11; i++) {
    c[escolherVariante(c, () => (s = (s + 0.37) % 1))]++;
    assert.ok(Math.abs(c.A - c.B) <= 1);
  }
  assert.equal(c.A + c.B, 11);
});

test('validarExperimento', () => {
  const ok = { variavel: 'gancho', fila: 'post', A: 'pergunta', B: 'número', metrica: 'salvamentos', duracao: { tipo: 'semanas', valor: 4 } };
  assert.deepEqual(validarExperimento(ok), []);
  assert.match(validarExperimento({ ...ok, B: 'pergunta' }).join(), /diferentes/);
  assert.match(validarExperimento({ ...ok, variavel: 'horario', A: '12h', B: '18:00' }).join(), /HH:MM/);
  assert.match(validarExperimento({ ...ok, variavel: 'formato', A: 'imagem', B: 'reel_omni' }).join(), /mesma fila/);
  assert.match(validarExperimento({ ...ok, variavel: 'hashtags', A: '3', B: '40' }).join(), /0 a 30/);
  assert.match(validarExperimento({ ...ok, duracao: { tipo: 'publicacoes', valor: 2 } }).join(), /Duração/);
});

const EXP = { id: 'e1', variavel: 'gancho', fila: 'post', A: 'pergunta', B: 'número', metrica: 'salvamentos', duracao: { tipo: 'publicacoes', valor: 10 }, janelaH: 72, estado: 'rodando', inicio: '2026-11-01T00:00:00Z', fim: null, contagem: { A: 0, B: 0 }, ultimoItemEm: null, resultado: null };
const post = (v, saved) => ({ experimento: { id: 'e1', variavel: 'gancho', variante: v, valor: v === 'A' ? 'pergunta' : 'número' }, publicadoEm: '2026-11-10T15:00:00Z', metricas72h: { reach: 1000, saved } });

test('resultado: amostra pequena avisa; 5 × 5 com diferença grande é conclusivo; sem 72 h não conta', () => {
  const pouco = calcularResultado(EXP, [post('A', 10), post('A', 12), post('B', 30), post('B', 33)]);
  assert.equal(pouco.conclusivo, false);
  assert.match(pouco.explicacao, /Amostra pequena: B \(número\) foi \d+% melhor/);
  const muito = calcularResultado(EXP, [...[10, 11, 12, 10, 11].map((s) => post('A', s)), ...[30, 31, 33, 29, 30].map((s) => post('B', s)), { ...post('A', 99), metricas72h: undefined }]);
  assert.deepEqual([muito.vencedor, muito.nA, muito.nB, muito.conclusivo], ['B', 5, 5, true]);
  assert.match(muito.explicacao, /Embaralhamos os resultados/);
  assert.equal(terminou(EXP, 10, new Date()), true);
  assert.equal(terminou({ ...EXP, duracao: { tipo: 'semanas', valor: 2 } }, 0, new Date('2026-11-10T00:00:00Z')), false);
});

test('horário: a variante sai da hora em que o post foi publicado (SP)', () => {
  const e = { variavel: 'horario', A: '12:00', B: '18:00' };
  assert.equal(varianteDoItem(e, { publicadoEm: '2026-11-10T15:05:00Z' }), 'A'); // 12:05 SP
  assert.equal(varianteDoItem(e, { publicadoEm: '2026-11-10T21:00:00Z' }), 'B'); // 18:00 SP
  assert.equal(varianteDoItem(e, { publicadoEm: '2026-11-10T12:00:00Z' }), null); // 09:00 SP
});

test('limitarHashtags corta o excesso e mantém as primeiras', () => {
  assert.equal(limitarHashtags('Texto bom.\n\n#cafe #coado #manha #receita', 2), 'Texto bom.\n\n#cafe #coado');
  assert.equal(limitarHashtags('Sem tags.', 3), 'Sem tags.');
  assert.equal(limitarHashtags('Oi #a #b', 0), 'Oi');
});

// ---------- Firestore ----------

const AGORA = new Date('2026-12-14T15:00:00Z'); // seg 12:00 SP: gera a vaga das 18:00
function banco(docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('config/autonomia', AUTONOMIA_PADRAO);
  db.docs.set('agendas/a', { fila: 'post', dias: [1], horarios: ['18:00'], ativo: true });
  db.docs.set('temas/t', { tema: 'Café', fila: 'post', formatoPadrao: 'imagem', prioridade: 3, ativo: true });
  db.docs.set(`custosMes/${competencia(AGORA)}`, { real: 0, reservado: 0 });
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  return db;
}

test('despacho: item da fila do experimento leva a variante e a contagem sobe; formato troca o formato', async () => {
  let db = banco({ 'experimentos/e1': { ...EXP, contagem: { A: 3, B: 2 } } });
  await despacho(AGORA);
  const item = db.ler('itens/1');
  assert.deepEqual(item.experimento, { id: 'e1', variavel: 'gancho', variante: 'B', valor: 'número' });
  assert.deepEqual(db.ler('experimentos/e1').contagem, { A: 3, B: 3 });

  db = banco({ 'experimentos/e2': { ...EXP, id: 'e2', variavel: 'formato', A: 'imagem', B: 'carrossel', contagem: { A: 1, B: 0 } } });
  await despacho(AGORA);
  assert.deepEqual([db.ler('itens/1').formato, db.ler('itens/1').experimento.variante], ['carrossel', 'B']);

  // Experimento de outra fila não toca no item.
  db = banco({ 'experimentos/e3': { ...EXP, id: 'e3', fila: 'video' } });
  await despacho(AGORA);
  assert.equal(db.ler('itens/1').experimento, undefined);
});

test('fecharExperimento: duração atingida → concluído, resultado e uma notificação', async () => {
  const itens = Object.fromEntries([...[10, 11, 12, 10, 11].map((s) => post('A', s)), ...[30, 31, 33, 29, 30].map((s) => post('B', s))].map((p, i) => [`itens/${i + 1}`, p]));
  const db = banco({ 'experimentos/e1': EXP, ...itens });
  assert.match(await fecharExperimento(AGORA), /concluído/);
  const e = db.ler('experimentos/e1');
  assert.equal(e.estado, 'concluido');
  assert.equal(e.resultado.vencedor, 'B');
  assert.equal(db.lista('notificacoes').filter((n) => n.titulo.includes('Experimento')).length, 1);
  assert.equal(await fecharExperimento(AGORA), 'sem experimento');
});
