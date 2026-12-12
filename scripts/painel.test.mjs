// Painel novo: agenda de publicação, aprovação com horário, hashtags da legenda e prompt das ideias.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANTECEDENCIA_MIN, proximaVaga, somarDias, vagasDoDia, vagasNaJanela } from '../lib/agenda.ts';
import { aprovadoMovel, destinoAprovado } from '../lib/fluxo.ts';
import { juntarHashtags, separarHashtags } from '../lib/hashtags.ts';
import { promptIdeias } from '../processador/prompts.ts';

// 14/12/2026 é segunda. SP = UTC−3.
const posts = { id: 'a1', fila: 'post', dias: [1, 3, 5], horarios: ['18:00', '12:00'], ativo: true };
const reels = { id: 'a2', fila: 'video', dias: [2], horarios: ['18:30'], ativo: true };

test('vagasDoDia: horários do dia em ordem, só agendas ativas, em ISO', () => {
  assert.deepEqual(vagasDoDia([posts, reels], '2026-12-14'), [
    { fila: 'post', hora: '12:00', quando: '2026-12-14T15:00:00.000Z' },
    { fila: 'post', hora: '18:00', quando: '2026-12-14T21:00:00.000Z' },
  ]);
  assert.deepEqual(vagasDoDia([{ ...posts, ativo: false }], '2026-12-14'), []);
  assert.equal(vagasDoDia([posts, reels], '2026-12-15')[0].fila, 'video');
  assert.equal(somarDias('2026-12-31', 1), '2027-01-01');
});

test('proximaVaga: pula horário passado e ocupado, respeita a fila', () => {
  const agora = new Date('2026-12-14T16:00:00Z'); // 13:00 em SP
  assert.equal(proximaVaga([posts, reels], 'post', new Set(), agora), '2026-12-14T21:00:00.000Z');
  assert.equal(proximaVaga([posts, reels], 'post', new Set(['2026-12-14T21:00:00.000Z']), agora), '2026-12-16T15:00:00.000Z');
  assert.equal(proximaVaga([posts, reels], 'video', new Set(), agora), '2026-12-15T21:30:00.000Z');
  assert.equal(proximaVaga([], 'post', new Set(), agora), null);
});

test('despacho gera 6 h antes: a vaga das 18:00 nasce às 12:00', () => {
  const as12 = new Date('2026-12-14T15:00:00Z');
  const vagas = vagasNaJanela([posts], new Date(as12.getTime() + ANTECEDENCIA_MIN * 60_000), 6);
  assert.deepEqual(vagas.map((v) => v.chave), ['a1_2026-12-14_18:00']);
  assert.equal(vagas[0].quando, '2026-12-14T21:00:00.000Z');
});

test('destinoAprovado: próximo horário, agora, data e sem vaga', () => {
  const agora = new Date('2026-12-14T16:00:00Z');
  assert.deepEqual(destinoAprovado('agora', null, null, agora), { status: 'APROVADO' });
  assert.deepEqual(destinoAprovado('proximo', null, '2026-12-14T21:00:00.000Z', agora), { status: 'AGENDADO', agendadoPara: '2026-12-14T21:00:00.000Z' });
  assert.deepEqual(destinoAprovado('proximo', null, null, agora), { status: 'AGENDADO', agendadoPara: null });
  assert.deepEqual(destinoAprovado('data', '2026-12-20T12:00:00-03:00', null, agora), { status: 'AGENDADO', agendadoPara: '2026-12-20T15:00:00.000Z' });
  assert.match(destinoAprovado('data', '2026-12-01T12:00', null, agora).erro, /passaram/);
  assert.match(destinoAprovado('data', '', null, agora).erro, /Escolha/);
  assert.ok(aprovadoMovel('AGENDADO') && aprovadoMovel('APROVADO'));
  assert.ok(!aprovadoMovel('PUBLICANDO') && !aprovadoMovel('PENDENTE_APROVACAO'));
});

test('hashtags: separa o bloco final e junta sem repetir', () => {
  assert.deepEqual(separarHashtags('Café bom.\n\n#CafeEspecial #Coado'), { texto: 'Café bom.', tags: ['CafeEspecial', 'Coado'] });
  assert.deepEqual(separarHashtags('Use #hashtag no meio e pronto.'), { texto: 'Use #hashtag no meio e pronto.', tags: [] });
  assert.deepEqual(separarHashtags('Sono.\n#DormirBem\n#Saúde'), { texto: 'Sono.', tags: ['DormirBem', 'Saúde'] });
  assert.equal(juntarHashtags('Café bom.', ['CafeEspecial', '#Coado', 'CafeEspecial', ' ']), 'Café bom.\n\n#CafeEspecial #Coado');
  assert.equal(juntarHashtags('Só texto. ', []), 'Só texto.');
});

test('promptIdeias: leva o pedido, as datas e os aprendizados só quando marcados', () => {
  const kit = { sobreNegocio: 'Cafeteria em Niterói', corPrincipal: '#111111', corTexto: '#FFFFFF', corDestaque: '#FFE14D', paleta: '', logoEm: [], tom: 'leve', cta: '', clichesProibidos: '' };
  const p = promptIdeias({ pedido: 'cafés para o Natal', hoje: '10/12/2026', kit, insights: ['"3 erros" (carrossel): 900 views'], datas: true });
  assert.match(p, /cafés para o Natal/);
  assert.match(p, /Cafeteria em Niterói/);
  assert.match(p, /10\/12\/2026/);
  assert.match(p, /3 erros/);
  const so = promptIdeias({ pedido: '', hoje: '10/12/2026', kit: null, insights: [], datas: false });
  assert.doesNotMatch(so, /Niterói|10\/12\/2026|funcionou no perfil/);
});
