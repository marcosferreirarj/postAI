// Fase 3 da v2: remix dos campeões. Regras puras e o despacho com remix sobre o Firestore em memória.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FakeFirestore } from './fakeFirestore.mjs';
import { AUTONOMIA_PADRAO } from '../lib/autonomia.ts';
import { competencia } from '../lib/orcamento.ts';
import { campeoes, copiaDoOriginal, itemRemix, podeRemixar, pontuacao } from '../lib/remix.ts';
import { usarBanco } from '../processador/firestore.ts';
import { despacho } from '../processador/tarefas/despacho.ts';

const AGORA = new Date('2026-12-14T15:00:00Z'); // seg 12:00 em SP: gera a vaga das 18:00
const dias = (n) => new Date(AGORA.getTime() - n * 86_400_000).toISOString();
const CFG = { ...AUTONOMIA_PADRAO.remix, ligado: true };
const pub = (id, saved, o = {}) => ({ id, codigo: Number(id), fila: 'post', formato: 'carrossel', status: 'PUBLICADO', publicadoEm: dias(10), criadoEm: dias(11), legenda: `Legenda do post ${id} com texto próprio`, roteiro: `Roteiro ${id}`, briefing: '', temaId: 't', tema: 'Café', metricas: { reach: 1000, saved, total_interactions: saved * 2 }, ...o });

test('pontuacao por critério', () => {
  const i = { metricas: { reach: 2000, saved: 40, total_interactions: 100 }, custoTotal: 2 };
  assert.equal(pontuacao(i, 'alcance'), 2000);
  assert.equal(pontuacao(i, 'salvamentos'), 20);
  assert.equal(pontuacao(i, 'engajamento'), 0.05);
  assert.equal(pontuacao(i, 'custo'), 20);
  assert.equal(pontuacao({ metricas: {} }, 'salvamentos'), null);
});

test('campeões: base mínima de 5, idade mínima, top 20% e ≥ 1,2 × mediana', () => {
  const quatro = ['1', '2', '3', '4'].map((id) => pub(id, 10));
  assert.deepEqual(campeoes(quatro, CFG, AGORA), { base: 4, campeoes: [] });
  // Novo demais (3 dias) não conta; com experimento não conta; fora dos 90 dias não conta.
  const itens = [...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((id) => pub(id, 10)), pub('10', 50), pub('11', 99, { publicadoEm: dias(3) }), pub('12', 99, { experimento: { id: 'e1', variavel: 'gancho', variante: 'A', valor: 'x' } }), pub('13', 99, { publicadoEm: dias(100) })];
  const r = campeoes(itens, CFG, AGORA, ['e1']);
  assert.equal(r.base, 10);
  assert.deepEqual(r.campeoes.map((c) => c.item.id), ['10']); // top 2, mas o 2º não passa de 1,2 × mediana
  // Todos iguais: ninguém é campeão.
  assert.equal(campeoes(['1', '2', '3', '4', '5'].map((id) => pub(id, 10)), CFG, AGORA).campeoes.length, 0);
});

test('podeRemixar: 1 a cada 21 dias e 2 no total', () => {
  assert.deepEqual(podeRemixar([], 21, AGORA), { ok: true });
  assert.match(podeRemixar([{ criadoEm: dias(5) }], 21, AGORA).motivo, /21 dias/);
  assert.deepEqual(podeRemixar([{ criadoEm: dias(30) }], 21, AGORA), { ok: true });
  assert.match(podeRemixar([{ criadoEm: dias(60) }, { criadoEm: dias(30) }], 21, AGORA).motivo, /2 remixes/);
});

test('itemRemix: RASCUNHO com remixDe, legenda proibida no briefing, sem arquivos; troca de formato muda a fila', () => {
  const o = pub('10', 50, { arquivos: [{ chave: 'x.jpg' }], destinos: ['instagram'] });
  const r = itemRemix(o, { codigo: 21, origem: 'manual', instante: AGORA.toISOString() });
  assert.deepEqual([r.status, r.remixDe, r.remixBase, r.arquivos.length, r.fila], ['RASCUNHO', '10', o.legenda, 0, 'post']);
  assert.match(r.briefing, /proibida/);
  assert.ok(r.briefing.includes(o.legenda));
  const reel = itemRemix(o, { codigo: 22, formato: 'reel_hibrido', origem: 'manual', instante: AGORA.toISOString() });
  assert.deepEqual([reel.fila, reel.formato, reel.duracaoAlvo], ['video', 'reel_hibrido', 20]);
  assert.equal(copiaDoOriginal(o.legenda, o.legenda), true);
  assert.equal(copiaDoOriginal('Três jeitos novos de fazer café sem amargor', o.legenda), false);
  assert.equal(copiaDoOriginal('qualquer', undefined), false);
});

function banco(remix, docs = {}) {
  const db = new FakeFirestore();
  db.docs.set('config/autonomia', { ...AUTONOMIA_PADRAO, remix: { ...CFG, aCada: 2, ...remix } });
  db.docs.set('agendas/a', { fila: 'post', dias: [1], horarios: ['18:00'], ativo: true });
  db.docs.set('temas/t', { tema: 'Café', fila: 'post', formatoPadrao: 'carrossel', prioridade: 3, ativo: true });
  db.docs.set(`custosMes/${competencia(AGORA)}`, { real: 0, reservado: 0 });
  for (const id of ['1', '2', '3', '4', '5', '6', '7', '8', '9']) db.docs.set(`itens/${id}`, pub(id, 10));
  db.docs.set('itens/10', pub('10', 50));
  db.docs.set('sistema/contadores', { item: 10 });
  for (const [p, d] of Object.entries(docs)) db.docs.set(p, d);
  usarBanco(db);
  return db;
}

test('despacho: na vez do remix (aCada), a vaga vira remix do campeão e zera o contador', async () => {
  const db = banco({}, { 'sistema/despacho': { desdeRemix: 1 } });
  assert.match(await despacho(AGORA), /1 item\(ns\) criados 11/);
  const novo = db.ler('itens/11');
  assert.equal(novo.remixDe, '10');
  assert.equal(novo.status, 'RASCUNHO');
  assert.equal(db.ler('sistema/despacho').desdeRemix, 0);
  assert.deepEqual(db.lista('acoesAuto').map((a) => a.tipo), ['remix']);
});

test('despacho: fora da vez, ou sem campeão elegível, usa o tema e conta a vaga', async () => {
  let db = banco({}, { 'sistema/despacho': { desdeRemix: 0 } });
  await despacho(AGORA);
  assert.equal(db.ler('itens/11').remixDe, undefined);
  assert.equal(db.ler('sistema/despacho').desdeRemix, 1);
  // Campeão já remixado há 5 dias: não é elegível; a vaga segue com o tema.
  db = banco({}, { 'sistema/despacho': { desdeRemix: 1 }, 'itens/99': { ...pub('99', 0), status: 'RASCUNHO', publicadoEm: null, remixDe: '10', criadoEm: dias(5) } });
  await despacho(AGORA);
  assert.equal(db.ler('itens/11').remixDe, undefined);
  assert.equal(db.ler('sistema/despacho').desdeRemix, 2);
  // Remix desligado: nunca.
  db = banco({ ligado: false }, { 'sistema/despacho': { desdeRemix: 9 } });
  await despacho(AGORA);
  assert.equal(db.ler('itens/11').remixDe, undefined);
});
