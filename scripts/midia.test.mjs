import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vagasNaJanela } from '../lib/agenda.ts';
import { fatorAtempo, orcamentoDePalavras } from '../lib/roteiro.ts';
import { blocos, gerarAss, tempoAss } from '../lib/legendas.ts';

test('vagasNaJanela: horário de São Paulo dentro da janela', () => {
  const seg = { id: 'a1', fila: 'post', dias: [1], horarios: ['09:00'], ativo: true };
  assert.deepEqual(vagasNaJanela([seg], new Date('2026-12-14T12:05:00Z'), 15).map((v) => v.chave), ['a1_2026-12-14_09:00']);
  assert.equal(vagasNaJanela([seg], new Date('2026-12-14T12:20:00Z'), 15).length, 0);
  assert.equal(vagasNaJanela([{ ...seg, ativo: false }], new Date('2026-12-14T12:05:00Z'), 15).length, 0);
  assert.equal(vagasNaJanela([seg], new Date('2026-12-15T12:05:00Z'), 15).length, 0);
  const noite = { ...seg, dias: [1], horarios: ['23:55'] };
  assert.deepEqual(vagasNaJanela([noite], new Date('2026-12-15T03:05:00Z'), 15).map((v) => v.chave), ['a1_2026-12-14_23:55']);
});

test('vagasNaJanela: janela que atravessa a meia-noite pega a vaga do dia anterior e devolve quando em ISO', () => {
  const seg = { id: 'a2', fila: 'video', dias: [1], horarios: ['23:58'], ativo: true };
  const v = vagasNaJanela([seg], new Date('2026-12-15T03:05:00Z'), 15);
  assert.equal(v.length, 1);
  assert.equal(v[0].fila, 'video');
  assert.equal(v[0].quando, '2026-12-15T02:58:00.000Z');
});

test('roteiro: orçamento de palavras e fator do atempo', () => {
  assert.equal(orcamentoDePalavras(20), 54);
  assert.equal(fatorAtempo(20, 20), 1);
  assert.equal(fatorAtempo(18, 20), 1);
  assert.ok(Math.abs(fatorAtempo(22, 20) - 1.1) < 1e-9);
  assert.equal(fatorAtempo(23.5, 20), null);
});

test('legendas ASS: tempo, blocos e estilo', () => {
  assert.equal(tempoAss(1.234), '0:00:01.23');
  assert.equal(tempoAss(65.5), '0:01:05.50');
  const p = 'Um dois três quatro. Cinco seis sete'.split(' ').map((t, i) => ({ texto: t, inicio: i, fim: i + 0.9 }));
  assert.deepEqual(blocos(p).map((b) => b.length), [3, 1, 3]);
  const ass = gerarAss(p);
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /PlayResY: 1920/);
  assert.match(ass, /Inter Display Black,78/);
  assert.match(ass, /,7,0,2,\d+,\d+,420,/);
  assert.equal((ass.match(/^Dialogue:/gm) || []).length, 7);
  assert.match(ass, /\\c&H00FFFF&/);
});

test('legendas ASS: chaves e barras do texto não viram comando', () => {
  const ass = gerarAss([{ texto: '{\\b1}oi', inicio: 0, fim: 1 }]);
  assert.doesNotMatch(ass, /\{\\b1\}/);
});

test('legendas ASS: "pop" só na primeira palavra de cada bloco', () => {
  const p = 'Um dois três quatro'.split(' ').map((t, i) => ({ texto: t, inicio: i, fim: i + 0.9 }));
  const linhas = gerarAss(p).split('\n').filter((l) => l.startsWith('Dialogue:'));
  assert.deepEqual(linhas.map((l) => l.includes('\\fscx120')), [true, false, false, true]);
});

test('gerarAss pinta a palavra falada na cor de destaque (ASS em BGR)', () => {
  const p = [{ texto: 'oi', inicio: 0, fim: 1 }];
  assert.ok(gerarAss(p).includes('{\\c&H00FFFF&}oi'), 'padrão amarelo');
  assert.ok(gerarAss(p, '#FF8800').includes('{\\c&H0088FF&}oi'));
});
