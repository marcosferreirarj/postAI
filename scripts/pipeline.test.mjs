import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DURACAO_ALVO, ETAPAS, MAX_REESCRITAS, MAX_TENTATIVAS, NOTA_MINIMA, decidirRubrica, proximaEtapa } from '../lib/pipeline.ts';

test('proximaEtapa segue a lista do formato e para em pronto', () => {
  assert.equal(proximaEtapa('imagem', null), 'roteiro');
  assert.equal(proximaEtapa('imagem', 'rubrica'), 'imagem');
  assert.equal(proximaEtapa('carrossel', 'imagem'), 'laminas');
  assert.equal(proximaEtapa('reel_hibrido', 'omni_aguardar'), 'render');
  assert.equal(proximaEtapa('reel_omni', 'render'), 'capa');
  assert.equal(proximaEtapa('imagem', 'pronto'), 'pronto');
  assert.deepEqual(ETAPAS.carrossel, ['roteiro', 'rubrica', 'imagem', 'laminas', 'pronto']);
});

test('decidirRubrica: abaixo de 7 reescreve até 2 vezes', () => {
  assert.equal(decidirRubrica(6.9, 0), 'reescrever');
  assert.equal(decidirRubrica(7, 0), 'seguir');
  assert.equal(decidirRubrica(3, 2), 'seguir');
  assert.equal(NOTA_MINIMA, 7);
  assert.equal(MAX_REESCRITAS, 2);
  assert.equal(MAX_TENTATIVAS, 3);
  assert.deepEqual(DURACAO_ALVO, { imagem: null, carrossel: null, reel_hibrido: 20, reel_omni: 15 });
});
