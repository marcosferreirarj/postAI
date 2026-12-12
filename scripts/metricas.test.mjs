import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aprendizados, diaSp, gradeHorarios, kpis, melhoresHorarios, serieAlcance } from '../lib/metricas.ts';
import { alcanceTotal, gradeOnline, porDiaDaSerie } from '../processador/instagram.ts';

const AGORA = new Date('2026-12-11T15:00:00Z'); // 12h em São Paulo
const dias = (n) => new Date(AGORA.getTime() - n * 86_400_000).toISOString();
const post = (id, formato, diasAtras, m, custo = 0) => ({ id, formato, legenda: `Post ${id}`, publicadoEm: dias(diasAtras), metricas: m, custo });

test('kpis: engajamento ponderado pelo alcance, comparação com o período anterior, seguidores só dos dias do período', () => {
  const posts = [
    post('1', 'imagem', 1, { reach: 100, total_interactions: 10, saved: 5 }, 0.5),
    post('2', 'carrossel', 3, { reach: 900, total_interactions: 45, saved: 20 }, 0.5),
    post('3', 'imagem', 10, { reach: 1000, total_interactions: 20, saved: 4 }), // período anterior
    post('4', 'imagem', 20, { reach: 5000, total_interactions: 999, saved: 99 }), // fora dos dois
  ];
  const seguidoresDia = { [diaSp(new Date(dias(1)))]: 3, [diaSp(new Date(dias(6)))]: 2, [diaSp(new Date(dias(8)))]: 50 };
  const conta = { coletadoEm: dias(0), alcanceDia: {}, seguidoresDia, alcanceJanela: { 7: 1200, '7ant': 1000 } };
  const k = kpis(posts, conta, 7, AGORA);
  assert.equal(k.alcance, 1200);
  assert.equal(k.alcanceVar.toFixed(2), '0.20');
  assert.equal(k.engajamento, 55 / 1000, 'Σinterações / Σalcance, não média de médias');
  assert.equal(k.engajamentoAnt, 0.02);
  assert.equal(k.salvos, 25);
  assert.equal(k.salvosAnt, 4);
  assert.equal(k.seguidores, 5);
  assert.equal(k.custoPorSeguidor, 0.2);
  assert.equal(k.posts.length, 2);
});

test('kpis: sem conta e sem posts, tudo vazio sem dividir por zero', () => {
  const k = kpis([], null, 30, AGORA);
  assert.equal(k.alcance, null);
  assert.equal(k.alcanceVar, null);
  assert.equal(k.engajamento, null);
  assert.equal(k.seguidores, null);
  assert.equal(k.custoPorSeguidor, null);
});

test('serieAlcance: um valor por dia de São Paulo, dia sem dado vira 0, o mais antigo primeiro', () => {
  const conta = { alcanceDia: { [diaSp(AGORA)]: 7, [diaSp(new Date(dias(2)))]: 4 } };
  const s = serieAlcance(conta, 7, AGORA);
  assert.equal(s.length, 7);
  assert.deepEqual(s.at(-1), { dia: diaSp(AGORA), valor: 7 });
  assert.equal(s.at(-3).valor, 4);
  assert.equal(s[0].valor, 0);
});

test('gradeHorarios: faixas de 3 h das 6h às 23h, normalizada pelo maior valor; melhoresHorarios dá os 3 maiores', () => {
  const online = Array(168).fill(0);
  online[4 * 24 + 18] = 30; // Qui 18h
  online[4 * 24 + 19] = 30;
  online[2 * 24 + 12] = 15; // Ter 12h
  online[1 * 24 + 9] = 3; // Seg 9h
  online[0 * 24 + 3] = 999; // madrugada fica fora da grade
  const g = gradeHorarios(online);
  assert.equal(g.length, 7);
  assert.equal(g[4][4], 1);
  assert.equal(g[2][2], 0.25);
  assert.deepEqual(melhoresHorarios(g), ['Qui 18h', 'Ter 12h', 'Seg 9h']);
});

test('aprendizados: formato com 2+ posts comparado ao engajamento do perfil; só diferenças de 20% ou mais', () => {
  const posts = [
    post('1', 'carrossel', 1, { reach: 100, total_interactions: 10 }),
    post('2', 'carrossel', 2, { reach: 100, total_interactions: 10 }),
    post('3', 'imagem', 1, { reach: 100, total_interactions: 2 }),
    post('4', 'imagem', 2, { reach: 100, total_interactions: 2 }),
    post('5', 'reel_hibrido', 1, { reach: 100, total_interactions: 6 }), // 1 post só: fora
  ];
  const a = aprendizados(posts);
  assert.deepEqual(a.map((x) => [x.formato, x.razao.toFixed(2)]), [['carrossel', '1.67'], ['imagem', '0.33']]);
});

test('porDiaDaSerie: end_time marca o fim do dia; o valor é do dia anterior em São Paulo', () => {
  const json = { data: [{ name: 'reach', values: [{ value: 12, end_time: '2026-12-10T08:00:00+0000' }, { value: 5, end_time: '2026-12-11T08:00:00+0000' }] }] };
  assert.deepEqual(porDiaDaSerie(json), { '2026-12-09': 12, '2026-12-10': 5 });
  assert.deepEqual(porDiaDaSerie({ data: [] }), {});
});

test('gradeOnline: média por dia da semana e hora de São Paulo, 168 posições', () => {
  // 2026-12-10 é quinta; hora 21 UTC = 18h em São Paulo.
  const json = { data: [{ name: 'online_followers', values: [{ value: { 21: 40 }, end_time: '2026-12-11T08:00:00+0000' }, { value: { 21: 20 }, end_time: '2026-12-18T08:00:00+0000' }] }] };
  const g = gradeOnline(json);
  assert.equal(g.length, 168);
  assert.equal(g[4 * 24 + 18], 30);
  assert.equal(gradeOnline({ data: [] }), null);
});

test('alcanceTotal: lê total_value e manda since/until em segundos', async () => {
  const original = globalThis.fetch;
  let url = '';
  globalThis.fetch = async (u) => {
    url = String(u);
    return new Response(JSON.stringify({ data: [{ name: 'reach', total_value: { value: 321 } }] }));
  };
  try {
    const r = await alcanceTotal('17', 'tok', new Date('2026-12-01T00:00:00Z'), new Date('2026-12-08T00:00:00Z'));
    assert.deepEqual(r, { ok: true, valor: 321 });
    assert.match(url, /metric_type=total_value/);
    assert.match(url, /since=1796083200/);
  } finally {
    globalThis.fetch = original;
  }
});
